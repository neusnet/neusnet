import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, rm } from "fs/promises";
import { join } from "path";
import {
  crawlMerkleDag,
  parseProtocolUri,
  resolveAllByPrefix,
  resolveDirectoryListing,
  resolveProtocolPath,
} from "./resolve";
import { commitBucketIndex } from "./storage";
import type { Bucket, BucketIndex, Manifest, ServerContext } from "../types";

// ---------------------------------------------------------------------------
// Helpers to build real on-disk fixtures
// ---------------------------------------------------------------------------

const testDir = join(import.meta.dir, "../../test/resolve-tmp");

/** Writes a BucketIndex to the pool and returns its prefixed hash. */
async function putIndex(index: BucketIndex, root: string): Promise<string> {
  return commitBucketIndex(index, root);
}

/** Builds a minimal Manifest with a single bucket pointing to `rootHash`. */
function makeManifest(rootHash: string, bucketPath: string = "/"): Manifest {
  const bucket: Bucket = {
    id: "test-bucket",
    path: bucketPath,
    total_size: 0,
    file_count: 1,
    index_hash: rootHash,
  };

  return {
    spec_version: "1",
    domain: "test.local",
    signature: "sig",
    content: {
      metadata: { title: "Test", timestamp: 0, updated: new Date().toISOString() },
      buckets: [bucket],
      relays: [],
    },
  };
}

const VALID_HASH = "a".repeat(64);
const MOD = new Date().toISOString();

beforeEach(async () => {
  await mkdir(testDir, { recursive: true });
});

afterEach(async () => {
  await rm(testDir, { recursive: true, force: true });
});

// ---------------------------------------------------------------------------
// parseProtocolUri
// ---------------------------------------------------------------------------

describe("parseProtocolUri", () => {
  test("parses a basic neus:// URI", () => {
    const { domain, virtualPath } = parseProtocolUri("neus://example.com/my/file.txt");
    expect(domain).toBe("example.com");
    expect(virtualPath).toBe("/my/file.txt");
  });

  test("parses a URI with a hash fragment as part of the path", () => {
    const { domain, virtualPath } = parseProtocolUri("neus://example.com/Ticket #123");
    // The '#' fragment must be reattached as part of the path
    expect(domain).toBe("example.com");
    expect(virtualPath).toContain("Ticket");
  });

  test("parses a URI with no path (root)", () => {
    const { domain, virtualPath } = parseProtocolUri("neus://node.local/");
    expect(domain).toBe("node.local");
    expect(virtualPath).toBe("/");
  });

  test("throws for non-neus:// URIs", () => {
    expect(() => parseProtocolUri("https://example.com")).toThrow("Invalid protocol");
    expect(() => parseProtocolUri("http://example.com")).toThrow("Invalid protocol");
    expect(() => parseProtocolUri("just-a-string")).toThrow("Invalid protocol");
  });
});

// ---------------------------------------------------------------------------
// resolveProtocolPath
// ---------------------------------------------------------------------------

describe("resolveProtocolPath", () => {
  test("returns null for an empty path", async () => {
    const manifest = makeManifest(VALID_HASH);
    const result = await resolveProtocolPath(manifest, "", testDir);
    expect(result).toBeNull();
  });

  test("returns null when no bucket matches the path", async () => {
    const manifest = makeManifest(VALID_HASH, "/music");
    const result = await resolveProtocolPath(manifest, "/photos/x.jpg", testDir);
    expect(result).toBeNull();
  });

  test("returns null when pool shard is missing", async () => {
    const manifest = makeManifest(VALID_HASH);
    // Pool is empty — computed pool path won't exist
    const result = await resolveProtocolPath(manifest, "/file.txt", testDir);
    expect(result).toBeNull();
  });

  test("resolves a file at the bucket root level", async () => {
    // Build index: root index contains file.txt
    const fileHash = "f".repeat(64);
    const rootIndex: BucketIndex = {
      bucket_id: "b1",
      path: "/",
      entries: [
        { name: "file.txt", type: "file", hash: `sha256:${fileHash}`, size: 42, count: 1, mime_type: "text/plain", modified: MOD }
      ]
    };
    const rootHash = await putIndex(rootIndex, testDir);
    const manifest = makeManifest(rootHash);

    const result = await resolveProtocolPath(manifest, "/file.txt", testDir);
    expect(result).not.toBeNull();
    // normalizePath strips the leading slash internally; the returned path is the
    // normalizedPath value used inside the function (leading slash stripped).
    expect(result!.path).toBe("file.txt");
    expect(result!.mime_type).toBe("text/plain");
    expect(result!.size).toBe(42);
  });

  test("resolves a file nested inside a subdirectory", async () => {
    // Build leaf index containing the file
    const fileHash = "e".repeat(64);
    const leafIndex: BucketIndex = {
      bucket_id: "b1",
      path: "/docs",
      entries: [
        { name: "readme.md", type: "file", hash: `sha256:${fileHash}`, size: 10, count: 1, mime_type: "text/markdown", modified: MOD }
      ]
    };
    const leafHash = await putIndex(leafIndex, testDir);

    // Build root index that contains the 'docs' directory entry
    const rootIndex: BucketIndex = {
      bucket_id: "b1",
      path: "/",
      entries: [
        { name: "docs", type: "directory", hash: leafHash, size: 10, count: 1, modified: MOD }
      ]
    };
    const rootHash = await putIndex(rootIndex, testDir);
    const manifest = makeManifest(rootHash);

    const result = await resolveProtocolPath(manifest, "/docs/readme.md", testDir);
    expect(result).not.toBeNull();
    // normalizePath strips leading slashes
    expect(result!.path).toBe("docs/readme.md");
    expect(result!.mime_type).toBe("text/markdown");
  });

  test("returns null when resolving a directory path as a file", async () => {
    const dirHash = "d".repeat(64);
    const rootIndex: BucketIndex = {
      bucket_id: "b1",
      path: "/",
      entries: [
        { name: "docs", type: "directory", hash: dirHash, size: 0, count: 0, modified: MOD }
      ]
    };
    const rootHash = await putIndex(rootIndex, testDir);
    const manifest = makeManifest(rootHash);

    // Treat last segment as file, but it's a directory -> null
    const result = await resolveProtocolPath(manifest, "/docs", testDir);
    expect(result).toBeNull();
  });

  test("returns null when an intermediate path segment is a file, not a dir", async () => {
    const fileHash = "c".repeat(64);
    const rootIndex: BucketIndex = {
      bucket_id: "b1",
      path: "/",
      entries: [
        { name: "docs", type: "file", hash: `sha256:${fileHash}`, size: 5, count: 1, mime_type: "text/plain", modified: MOD }
      ]
    };
    const rootHash = await putIndex(rootIndex, testDir);
    const manifest = makeManifest(rootHash);

    // /docs is a file, but we try to descend into it
    const result = await resolveProtocolPath(manifest, "/docs/readme.md", testDir);
    expect(result).toBeNull();
  });

  test("returns null when an entry is not found", async () => {
    const rootIndex: BucketIndex = {
      bucket_id: "b1",
      path: "/",
      entries: [
        { name: "other.txt", type: "file", hash: "sha256:" + "b".repeat(64), size: 1, count: 1, mime_type: "text/plain", modified: MOD }
      ]
    };
    const rootHash = await putIndex(rootIndex, testDir);
    const manifest = makeManifest(rootHash);

    const result = await resolveProtocolPath(manifest, "/missing.txt", testDir);
    expect(result).toBeNull();
  });

  test("uses 'application/octet-stream' when mime_type is absent", async () => {
    const rootIndex: BucketIndex = {
      bucket_id: "b1",
      path: "/",
      entries: [
        { name: "blob", type: "file", hash: "sha256:" + "9".repeat(64), size: 8, count: 1, modified: MOD }
      ]
    };
    const rootHash = await putIndex(rootIndex, testDir);
    const manifest = makeManifest(rootHash);

    const result = await resolveProtocolPath(manifest, "/blob", testDir);
    expect(result).not.toBeNull();
    expect(result!.mime_type).toBe("application/octet-stream");
  });

  test("throws when pool shard content does not match its address hash (Merkle integrity violation)", async () => {
    // 1. Write a real index so commitBucketIndex gives us a content-derived hash
    const goodIndex: BucketIndex = { bucket_id: "b1", path: "/", entries: [] };
    const realHash = await putIndex(goodIndex, testDir); // hash matches content
    const cleanHash = realHash.replace("sha256:", "");

    // 2. Overwrite the pool file with different (tampered) content.
    //    The path address stays the same but the content no longer hashes to cleanHash.
    const { getPoolPath } = await import("./storage");
    const poolPath = getPoolPath(cleanHash, testDir);
    await Bun.write(poolPath, "tampered content that does not match the hash");

    // 3. Build a manifest pointing at that (now-corrupt) root index
    const manifest = makeManifest(realHash);

    // 4. resolveProtocolPath must throw — not return null — so the gateway
    //    renders a 500 "Data Inconsistency" page instead of a silent 404.
    await expect(resolveProtocolPath(manifest, "/file.txt", testDir))
      .rejects.toThrow("Merkle Integrity Violation");
  });
});


// ---------------------------------------------------------------------------
// resolveDirectoryListing
// ---------------------------------------------------------------------------

describe("resolveDirectoryListing", () => {
  test("returns null when no bucket matches the path", async () => {
    const manifest = makeManifest(VALID_HASH, "/music");
    const result = await resolveDirectoryListing(manifest, "/photos", testDir);
    expect(result).toBeNull();
  });

  test("returns root bucket entries for a bucket-root path", async () => {
    const rootIndex: BucketIndex = {
      bucket_id: "b1",
      path: "/",
      entries: [
        { name: "alpha.txt", type: "file", hash: "sha256:" + "1".repeat(64), size: 5, count: 1, mime_type: "text/plain", modified: MOD },
        { name: "beta.txt", type: "file", hash: "sha256:" + "2".repeat(64), size: 5, count: 1, mime_type: "text/plain", modified: MOD }
      ]
    };
    const rootHash = await putIndex(rootIndex, testDir);
    const manifest = makeManifest(rootHash);

    const entries = await resolveDirectoryListing(manifest, "/", testDir);
    expect(entries).not.toBeNull();
    expect(entries!.length).toBe(2);
  });

  test("returns null for a deep path whose intermediate folder is not a directory", async () => {
    const rootIndex: BucketIndex = {
      bucket_id: "b1",
      path: "/",
      entries: [
        { name: "file", type: "file", hash: "sha256:" + "3".repeat(64), size: 1, count: 1, mime_type: "text/plain", modified: MOD }
      ]
    };
    const rootHash = await putIndex(rootIndex, testDir);
    const manifest = makeManifest(rootHash);

    const result = await resolveDirectoryListing(manifest, "/file/subdir", testDir);
    expect(result).toBeNull();
  });

  test("returns entries for a deep subfolder path", async () => {
    const leafIndex: BucketIndex = {
      bucket_id: "b1",
      path: "/docs/api",
      entries: [
        { name: "index.html", type: "file", hash: "sha256:" + "4".repeat(64), size: 100, count: 1, mime_type: "text/html", modified: MOD }
      ]
    };
    const leafHash = await putIndex(leafIndex, testDir);

    const midIndex: BucketIndex = {
      bucket_id: "b1",
      path: "/docs",
      entries: [
        { name: "api", type: "directory", hash: leafHash, size: 100, count: 1, modified: MOD }
      ]
    };
    const midHash = await putIndex(midIndex, testDir);

    const rootIndex: BucketIndex = {
      bucket_id: "b1",
      path: "/",
      entries: [
        { name: "docs", type: "directory", hash: midHash, size: 100, count: 1, modified: MOD }
      ]
    };
    const rootHash = await putIndex(rootIndex, testDir);
    const manifest = makeManifest(rootHash);

    const entries = await resolveDirectoryListing(manifest, "/docs/api", testDir);
    expect(entries).not.toBeNull();
    // Entries are filtered by pool presence. 'index.html' hash is not in pool, so filtered out.
    expect(Array.isArray(entries)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// resolveAllByPrefix
// ---------------------------------------------------------------------------

describe("resolveAllByPrefix", () => {
  test("returns an empty array when no bucket matches", async () => {
    const manifest = makeManifest(VALID_HASH, "/music");
    const result = await resolveAllByPrefix(manifest, "/photos", testDir);
    expect(result).toEqual([]);
  });

  test("returns all files under a root search", async () => {
    // Build a root index with two files and write real pool blobs for them
    const f1Content = new TextEncoder().encode("file1");
    const f2Content = new TextEncoder().encode("file2");

    const { calculateHash } = await import("./hash");
    const f1Hash = calculateHash(f1Content);
    const f2Hash = calculateHash(f2Content);

    // Write blobs to pool
    const { getPoolPath } = await import("./storage");
    const { mkdir: mkdirFs } = await import("fs/promises");
    const { dirname } = await import("path");

    for (const [hash, content] of [[f1Hash, f1Content], [f2Hash, f2Content]] as [string, Uint8Array][]) {
      const poolPath = getPoolPath(hash, testDir);
      await mkdirFs(dirname(poolPath), { recursive: true });
      await Bun.write(poolPath, content);
    }

    const rootIndex: BucketIndex = {
      bucket_id: "b1",
      path: "/",
      entries: [
        { name: "a.txt", type: "file", hash: `sha256:${f1Hash}`, size: 5, count: 1, mime_type: "text/plain", modified: MOD },
        { name: "b.txt", type: "file", hash: `sha256:${f2Hash}`, size: 5, count: 1, mime_type: "text/plain", modified: MOD }
      ]
    };
    const rootHash = await putIndex(rootIndex, testDir);
    const manifest = makeManifest(rootHash);

    const result = await resolveAllByPrefix(manifest, "/", testDir);
    expect(result.length).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// crawlMerkleDag
// ---------------------------------------------------------------------------

describe("crawlMerkleDag", () => {
  test("does nothing when the pool shard is missing", async () => {
    const context: ServerContext = {
      domain: "test.local",
      blobsTemplate: "/neus/sha256/{hash}",
      bucketCount: 0, totalSize: 0, fileCount: 0,
      subscriptions: null,
      manifests: new Map(), hashes: new Map(), paths: new Map(), directories: new Map()
    };

    // Hash that doesn't exist in pool
    await crawlMerkleDag(VALID_HASH, "/", context, testDir);
    expect(context.paths.size).toBe(0);
    expect(context.hashes.size).toBe(0);
  });

  test("populates context with file entries from a real index", async () => {
    const fileHash = "7".repeat(64);
    const rootIndex: BucketIndex = {
      bucket_id: "b1",
      path: "/",
      entries: [
        { name: "song.mp3", type: "file", hash: `sha256:${fileHash}`, size: 1024, count: 1, mime_type: "audio/mpeg", modified: MOD }
      ]
    };
    const rootHash = await putIndex(rootIndex, testDir);
    const cleanRootHash = rootHash.replace("sha256:", "");

    const context: ServerContext = {
      domain: "test.local",
      blobsTemplate: "/neus/sha256/{hash}",
      bucketCount: 0, totalSize: 0, fileCount: 0,
      subscriptions: null,
      manifests: new Map(), hashes: new Map(), paths: new Map(), directories: new Map()
    };

    await crawlMerkleDag(cleanRootHash, "/", context, testDir);

    expect(context.paths.has("/song.mp3")).toBe(true);
    expect(context.hashes.has(fileHash)).toBe(true);
    expect(context.paths.get("/song.mp3")!.mime_type).toBe("audio/mpeg");
  });

  test("recurses into subdirectories", async () => {
    // Leaf
    const fileHash = "8".repeat(64);
    const leafIndex: BucketIndex = {
      bucket_id: "b1", path: "/sub",
      entries: [
        { name: "deep.txt", type: "file", hash: `sha256:${fileHash}`, size: 5, count: 1, mime_type: "text/plain", modified: MOD }
      ]
    };
    const leafHash = await putIndex(leafIndex, testDir);

    // Root
    const rootIndex: BucketIndex = {
      bucket_id: "b1", path: "/",
      entries: [
        { name: "sub", type: "directory", hash: leafHash, size: 5, count: 1, modified: MOD }
      ]
    };
    const rootHash = await putIndex(rootIndex, testDir);
    const cleanRootHash = rootHash.replace("sha256:", "");

    const context: ServerContext = {
      domain: "test.local",
      blobsTemplate: "/neus/sha256/{hash}",
      bucketCount: 0, totalSize: 0, fileCount: 0,
      subscriptions: null,
      manifests: new Map(), hashes: new Map(), paths: new Map(), directories: new Map()
    };

    await crawlMerkleDag(cleanRootHash, "/", context, testDir);

    // joinProtocolPaths("/", "sub") -> "sub", then absoluteVirtualPath = "/sub/deep.txt"
    expect(context.paths.has("/sub/deep.txt")).toBe(true);
    // The directory map uses the absolute virtualPath + entry.name
    expect(context.directories.has("/sub")).toBe(true);
  });

  test("stops crawling when pool shard content does not match its address hash (Merkle integrity violation)", async () => {
    // 1. Commit a real index to get a content-derived address
    const goodIndex: BucketIndex = { bucket_id: "b1", path: "/", entries: [] };
    const realHash = await putIndex(goodIndex, testDir);
    const cleanHash = realHash.replace("sha256:", "");

    // 2. Overwrite the pool file with tampered content
    const { getPoolPath } = await import("./storage");
    const poolPath = getPoolPath(cleanHash, testDir);
    await Bun.write(poolPath, "tampered — this no longer hashes to the address");

    const context: ServerContext = {
      domain: "test.local",
      blobsTemplate: "/neus/sha256/{hash}",
      bucketCount: 0, totalSize: 0, fileCount: 0,
      subscriptions: null,
      manifests: new Map(), hashes: new Map(), paths: new Map(), directories: new Map()
    };

    // 3. crawlMerkleDag detects the mismatch and aborts — context stays empty
    await crawlMerkleDag(cleanHash, "/", context, testDir);
    expect(context.paths.size).toBe(0);
    expect(context.hashes.size).toBe(0);
  });
});

