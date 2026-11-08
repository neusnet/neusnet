import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import { publishAction } from "../../src/cli/publish/publish";
import { calculateHash } from "../../src/core/hash";
import { buildContext, startNode } from "../../src/server/daemon";

describe("Cache headers and CORS on public protocol routes", () => {
  const TEST_ROOT = "/tmp/test-cache-cors";
  const STORAGE = join(TEST_ROOT, "storage");
  const SOURCE = join(TEST_ROOT, "source");

  const PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const DOMAIN = "miku.voc";
  const CONTENT = "Hello Luka!";
  const BLOB_HASH = calculateHash(new TextEncoder().encode(CONTENT));

  let server: any;
  let base: string;

  beforeEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
    await mkdir(STORAGE, { recursive: true });
    await mkdir(SOURCE, { recursive: true });
    await writeFile(join(SOURCE, "hello.txt"), CONTENT);
    await publishAction(SOURCE, { bucket: "root", path: "/", storageRoot: STORAGE, domain: DOMAIN, key: PRIV });

    const context = await buildContext(join(STORAGE, "neusnet.manifest.json"), STORAGE);
    server = await startNode(0, context, STORAGE);
    base = `http://localhost:${server.port}`;
  });

  afterEach(async () => {
    server?.stop();
    server = undefined;
    await new Promise(r => setTimeout(r, 100));
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
  });

  it("serves blobs as immutable, with the hash as ETag", async () => {
    const res = await fetch(`${base}/neus/sha256/${BLOB_HASH}`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(CONTENT);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(res.headers.get("ETag")).toBe(`"${BLOB_HASH}"`);
  });

  it("answers 304 with no body when the client already has the blob", async () => {
    const res = await fetch(`${base}/neus/sha256/${BLOB_HASH}`, { headers: { "If-None-Match": `"${BLOB_HASH}"` } });
    expect(res.status).toBe(304);
    expect(await res.text()).toBe("");
    expect(res.headers.get("ETag")).toBe(`"${BLOB_HASH}"`);

    // A weak validator, a list, and * all count as a match
    for (const header of [`W/"${BLOB_HASH}"`, `"other", "${BLOB_HASH}"`, "*"]) {
      const again = await fetch(`${base}/neus/sha256/${BLOB_HASH}`, { headers: { "If-None-Match": header } });
      expect(again.status).toBe(304);
    }

    const stale = await fetch(`${base}/neus/sha256/${BLOB_HASH}`, { headers: { "If-None-Match": '"someotherhash"' } });
    expect(stale.status).toBe(200);
  });

  it("keeps range reads working and tagged", async () => {
    const res = await fetch(`${base}/neus/sha256/${BLOB_HASH}`, { headers: { Range: "bytes=0-4" } });
    expect(res.status).toBe(206);
    expect(await res.text()).toBe("Hello");
    expect(res.headers.get("ETag")).toBe(`"${BLOB_HASH}"`);
    expect(res.headers.get("Cache-Control")).toContain("immutable");
  });

  it("revalidates manifests and the descriptor: short max-age, body ETag, 304", async () => {
    for (const path of [`/.well-known/neusnet/domains/${DOMAIN}/manifest.json`, "/.well-known/neusnet/node.json"]) {
      const res = await fetch(`${base}${path}`);
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("public, max-age=60");
      expect(res.headers.get("Content-Type")).toBe("application/json");

      const etag = res.headers.get("ETag")!;
      expect(etag).toMatch(/^"[a-f0-9]{64}"$/);

      const again = await fetch(`${base}${path}`, { headers: { "If-None-Match": etag } });
      expect(again.status).toBe(304);
      expect(again.headers.get("ETag")).toBe(etag);
    }
  });

  it("changes the manifest ETag when the manifest changes", async () => {
    const path = `${base}/.well-known/neusnet/domains/${DOMAIN}/manifest.json`;
    const before = (await fetch(path)).headers.get("ETag");

    await writeFile(join(SOURCE, "second.txt"), "another file");
    await publishAction(SOURCE, { bucket: "root", path: "/", storageRoot: STORAGE, domain: DOMAIN, key: PRIV });

    const after = await fetch(path, { headers: { "If-None-Match": before! } });
    expect(after.status).toBe(200);
    expect(after.headers.get("ETag")).not.toBe(before);
  });

  it("sends CORS headers on every public route, errors included", async () => {
    const urls = [
      `${base}/neus/sha256/${BLOB_HASH}`,
      `${base}/neus/sha256/${"a".repeat(64)}`, // not in the pool: 404
      `${base}/neus/sha256/not-a-hash`, // 400
      `${base}/.well-known/neusnet/domains/${DOMAIN}/manifest.json`,
      `${base}/.well-known/neusnet/domains/nobody.test/manifest.json`, // 404
      `${base}/.well-known/neusnet/node.json`,
    ];
    for (const url of urls) {
      const res = await fetch(url);
      expect(res.headers.get("Access-Control-Allow-Origin"), url).toBe("*");
      expect(res.headers.get("Access-Control-Expose-Headers"), url).toContain("Content-Range");
    }
  });

  it("answers a preflight for protocol URLs only", async () => {
    const preflight = await fetch(`${base}/neus/sha256/${BLOB_HASH}`, {
      method: "OPTIONS",
      headers: { Origin: "https://example.org", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "range" },
    });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(preflight.headers.get("Access-Control-Allow-Headers")).toContain("Range");
    expect(preflight.headers.get("Access-Control-Allow-Methods")).toContain("GET");

    const elsewhere = await fetch(`${base}/somewhere/else`, { method: "OPTIONS" });
    expect(elsewhere.status).toBe(404);
  });
});
