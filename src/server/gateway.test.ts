import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, rm } from "fs/promises";
import { join } from "path";
import { handleGatewayRequest } from "./gateway";
import { commitBucketIndex } from "../core/storage";
import type { BucketIndex, Manifest, ServerContext } from "../types";

const testDir = join(import.meta.dir, "../../test/gateway-tmp");
const MOD = new Date().toISOString();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function putIndex(index: BucketIndex): Promise<string> {
  return commitBucketIndex(index, testDir);
}

function makeContext(overrides: Partial<ServerContext> = {}): ServerContext {
  return {
    domain: "test.local",
    blobsTemplate: "/neus/sha256/{hash}",
    bucketCount: 0,
    totalSize: 0,
    fileCount: 0,
    subscriptions: null,
    manifests: new Map(),
    hashes: new Map(),
    paths: new Map(),
    directories: new Map([["/", new Set()]]),
    ...overrides,
  };
}

function makeManifest(domain: string, rootHash: string): Manifest {
  return {
    spec_version: "1",
    domain,
    signature: "sig",
    content: {
      metadata: { title: domain, timestamp: 0, updated: MOD },
      buckets: [{ id: "b1", path: "/", total_size: 0, file_count: 0, index_hash: rootHash }],
      relays: [],
    },
  };
}

function req(url: string, method = "GET"): Request {
  return new Request(url, { method });
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(async () => {
  await mkdir(testDir, { recursive: true });
});

afterEach(async () => {
  await rm(testDir, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("handleGatewayRequest", () => {

  // 1. /dashboard/ → Dashboard (the root is left to whatever else serves the domain)

  test("returns the dashboard HTML for GET /dashboard/", async () => {
    const ctx = makeContext();
    const res = await handleGatewayRequest(req("http://localhost/dashboard/"), ctx, testDir);

    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    expect(res!.headers.get("Content-Type")).toContain("text/html");
    const body = await res!.text();
    expect(body).toContain("<!DOCTYPE html>");
  });

  test("redirects /dashboard to /dashboard/", async () => {
    const ctx = makeContext();
    const res = await handleGatewayRequest(req("http://localhost/dashboard"), ctx, testDir);

    expect(res!.status).toBe(301);
    expect(res!.headers.get("Location")).toBe("http://localhost/dashboard/");
  });

  test("does not serve the root path", async () => {
    const ctx = makeContext();
    const res = await handleGatewayRequest(req("http://localhost/"), ctx, testDir);
    expect(res).toBeNull();
  });

  // 2. Non-gateway paths → null (pass-through)

  test("returns null for a non-gateway, non-root path", async () => {
    const ctx = makeContext();
    const res = await handleGatewayRequest(req("http://localhost/api/health"), ctx, testDir);
    expect(res).toBeNull();
  });

  // 3. /neus/ file resolution from pre-populated context.paths

  test("serves a file found in context.paths (pre-cached)", async () => {
    // Write real content to pool so the file actually exists
    const content = new TextEncoder().encode("Hello Neusnet!");
    const { calculateHash } = await import("../core/hash");
    const hash = calculateHash(content);
    const { getPoolPath } = await import("../core/storage");
    const { dirname } = await import("path");
    const { mkdir: mkFs } = await import("fs/promises");
    const poolPath = getPoolPath(hash, testDir);
    await mkFs(dirname(poolPath), { recursive: true });
    await Bun.write(poolPath, content);

    const ctx = makeContext({
      paths: new Map([["/hello.txt", { hash, mime_type: "text/plain", size: 14, file_name: "hello.txt" }]]),
    });

    const res = await handleGatewayRequest(req("http://localhost/neus/hello.txt"), ctx, testDir);

    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    expect(res!.headers.get("Content-Type")).toBe("text/plain");
  });

  // 4. /neus/ file not in paths → lazy resolution via manifest

  test("returns null (404 fallthrough) for an unknown file path", async () => {
    const rootIndex: BucketIndex = { bucket_id: "b1", path: "/", entries: [] };
    const rootHash = await putIndex(rootIndex);
    const manifest = makeManifest("test.local", rootHash);

    const ctx = makeContext({
      manifests: new Map([["test.local", manifest]]),
    });

    // /neus/missing.txt is not in paths and not in the DAG
    const res = await handleGatewayRequest(req("http://localhost/neus/missing.txt"), ctx, testDir);
    // No file AND context.directories has no entry for /missing.txt → returns null
    expect(res).toBeNull();
  });

  // 5. Directory listing redirect (no trailing slash)

  test("redirects a directory path without trailing slash to one with trailing slash", async () => {
    const ctx = makeContext({
      directories: new Map([
        ["/", new Set(["docs/"])],
        ["/docs", new Set()],
      ]),
    });

    const res = await handleGatewayRequest(req("http://localhost/neus/docs"), ctx, testDir);

    expect(res).not.toBeNull();
    expect(res!.status).toBe(301);
    expect(res!.headers.get("Location")).toContain("/neus/docs/");
  });

  // 6. Directory listing render

  test("renders an explorer page for a known directory", async () => {
    const ctx = makeContext({
      domain: "test.local",
      blobsTemplate: "/neus/sha256/{hash}",
      directories: new Map([
        ["/", new Set(["music/"])],
        ["/music", new Set()],
      ]),
    });

    const res = await handleGatewayRequest(req("http://localhost/neus/music/"), ctx, testDir);

    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    const body = await res!.text();
    expect(body).toContain("<!DOCTYPE html>");
  });

  // 7. Root / explorer page

  test("renders the root explorer page for /neus/", async () => {
    const ctx = makeContext({
      domain: "test.local",
      blobsTemplate: "/neus/sha256/{hash}",
      directories: new Map([["/", new Set(["photos/"])]]),
    });

    const res = await handleGatewayRequest(req("http://localhost/neus/"), ctx, testDir);

    expect(res).not.toBeNull();
    expect(res!.status).toBe(200);
    const body = await res!.text();
    expect(body).toContain("<!DOCTYPE html>");
  });

  // 8. Mirror namespace resolution

  test("resolves a mirrored domain path correctly", async () => {
    const rootIndex: BucketIndex = { bucket_id: "m1", path: "/", entries: [] };
    const rootHash = await putIndex(rootIndex);
    const mirrorManifest = makeManifest("remote.local", rootHash);

    const ctx = makeContext({
      domain: "test.local",
      blobsTemplate: "/neus/sha256/{hash}",
      manifests: new Map([["remote.local", mirrorManifest]]),
      directories: new Map([
        ["/", new Set(["mirror/"])],
        ["/mirror", new Set(["remote.local/"])],
        ["/mirror/remote.local", new Set()],
      ]),
    });

    const res = await handleGatewayRequest(req("http://localhost/neus/mirror/remote.local/"), ctx, testDir);

    expect(res).not.toBeNull();
    // Should render the explorer for the mirror path
    expect(res!.status).toBe(200);
  });
});
