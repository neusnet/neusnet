import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import { mirrorAction } from "../../src/cli/mirror/mirror";
import { publishAction } from "../../src/cli/publish/publish";
import { clearBlobTemplateCache } from "../../src/core/mirror";
import { buildContext, startNode } from "../../src/server/daemon";

describe("Node descriptor: blobs live where node.json says", () => {
  const TEST_ROOT = "/tmp/test-node-descriptor";
  const MIKU_STORAGE = join(TEST_ROOT, "miku_storage");
  const KAITO_STORAGE = join(TEST_ROOT, "kaito_storage");
  const SOURCE = join(TEST_ROOT, "source");

  const MIKU_PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const MIKU_PUB = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
  const MIKU_DOMAIN = "miku.voc";

  let server: any;
  const previousBlobsPath = process.env.NEUS_BLOBS_PATH;

  async function startMiku() {
    await writeFile(join(SOURCE, "hello.txt"), "Hello Luka!");
    await publishAction(SOURCE, { bucket: "root", path: "/", storageRoot: MIKU_STORAGE, domain: MIKU_DOMAIN, key: MIKU_PRIV });
    const context = await buildContext(join(MIKU_STORAGE, "neusnet.manifest.json"), MIKU_STORAGE);
    server = await startNode(0, context, MIKU_STORAGE);
    return `http://localhost:${server.port}`;
  }

  beforeEach(async () => {
    clearBlobTemplateCache();
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
    await mkdir(MIKU_STORAGE, { recursive: true });
    await mkdir(KAITO_STORAGE, { recursive: true });
    await mkdir(SOURCE, { recursive: true });
  });

  afterEach(async () => {
    server?.stop();
    server = undefined;
    if (previousBlobsPath === undefined) delete process.env.NEUS_BLOBS_PATH;
    else process.env.NEUS_BLOBS_PATH = previousBlobsPath;
    await new Promise(r => setTimeout(r, 100));
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
  });

  it("announces the default blob path and the published domain", async () => {
    delete process.env.NEUS_BLOBS_PATH;
    const base = await startMiku();

    const res = await fetch(`${base}/.well-known/neusnet/node.json`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ spec_version: "1.0", domain: MIKU_DOMAIN, blobs: "/neus/sha256/{hash}" });
  });

  it("mounts the blob route at NEUS_BLOBS_PATH and a mirror follows it", async () => {
    process.env.NEUS_BLOBS_PATH = "/files/{hash}";
    const base = await startMiku();

    const descriptor = await (await fetch(`${base}/.well-known/neusnet/node.json`)).json() as any;
    expect(descriptor.blobs).toBe("/files/{hash}");

    // The default path is no longer ours
    const missing = await fetch(`${base}/neus/sha256/${"a".repeat(64)}`);
    expect(missing.status).toBe(404);

    await mirrorAction(MIKU_DOMAIN, KAITO_STORAGE, { peer: base, key: MIKU_PUB });
    expect(existsSync(join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "neusnet.manifest.json"))).toBe(true);
  });

  it("refuses to start with an invalid NEUS_BLOBS_PATH", async () => {
    for (const bad of ["files/{hash}", "/files/", "/a/{hash}/b", "/{hash}/{hash}", "ftp://x/{hash}"]) {
      process.env.NEUS_BLOBS_PATH = bad;
      await expect(buildContext("", MIKU_STORAGE)).rejects.toThrow("Invalid NEUS_BLOBS_PATH");
    }
  });
});
