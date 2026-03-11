import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import { join } from "path";
import { publishAction } from "../../src/cli/publish/publish";
import { unpublishAction } from "../../src/cli/unpublish/unpublish";
import { decodeBucketIndex } from "../../src/core/flatbuffers/codec";

describe("CLI Unpublish Action", () => {
  const TEST_ROOT = "/tmp/test-unpublish-action";
  const TEST_STORAGE = join(TEST_ROOT, "storage");
  const SOURCE_DIR = join(TEST_ROOT, "source");
  const TEST_KEY = "1122334455667788990011223344556677889900112233445566778899001122";
  const TEST_DOMAIN = "test.neus";

  beforeEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
    await mkdir(TEST_STORAGE, { recursive: true });
    await mkdir(SOURCE_DIR, { recursive: true });

    // Setup: Publish some initial content
    const imgDir = join(SOURCE_DIR, "images");
    await mkdir(imgDir);
    await writeFile(join(SOURCE_DIR, "index.html"), "home");
    await writeFile(join(imgDir, "miku.png"), "leek");
    await writeFile(join(imgDir, "rin.png"), "orange");

    process.env.NEUS_DOMAIN = TEST_DOMAIN;
    await publishAction(SOURCE_DIR, {
      bucket: "root",
      path: "/",
      storageRoot: TEST_STORAGE,
      domain: TEST_DOMAIN,
      key: TEST_KEY
    });
  });

  afterEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
  });

  it("should remove a single file from the manifest", async () => {
    const path = `index.html`;
    const result = await unpublishAction(path, TEST_STORAGE, { domain: TEST_DOMAIN, key: TEST_KEY });

    expect(result).toBe(true);

    const manifest = JSON.parse(await readFile(join(TEST_STORAGE, "neusnet.manifest.json"), "utf-8"));
    const bucket = manifest.content.buckets[0];

    // Verify file count updated (3 total: index.html, miku.png, rin.png -> 2)
    expect(bucket.file_count).toBe(2);

    // Verify index content
    const hash = bucket.index_hash.split(":")[1];
    const indexPath = getShardedPath(TEST_STORAGE, hash);
    const index = decodeBucketIndex(new Uint8Array(await readFile(indexPath)));
    expect(index.entries.find((e: any) => e.name === "index.html")).toBeUndefined();
    expect(index.entries.find((e: any) => e.name === "images")).toBeDefined();
  });

  it("should remove an entire directory recursiveley", async () => {
    const path = `images`;
    const result = await unpublishAction(path, TEST_STORAGE, { domain: TEST_DOMAIN, key: TEST_KEY });

    expect(result).toBe(true);

    const manifest = JSON.parse(await readFile(join(TEST_STORAGE, "neusnet.manifest.json"), "utf-8"));
    const bucket = manifest.content.buckets[0];

    // index.html remains
    expect(bucket.file_count).toBe(1);

    const hash = bucket.index_hash.split(":")[1];
    const index = decodeBucketIndex(new Uint8Array(await readFile(getShardedPath(TEST_STORAGE, hash))));
    expect(index.entries.find((e: any) => e.name === "images")).toBeUndefined();
    expect(index.entries.find((e: any) => e.name === "index.html")).toBeDefined();
  });

  it("should remove a file inside a nested directory", async () => {
    const path = `images/miku.png`;
    const result = await unpublishAction(path, TEST_STORAGE, { domain: TEST_DOMAIN, key: TEST_KEY });

    expect(result).toBe(true);

    const manifest = JSON.parse(await readFile(join(TEST_STORAGE, "neusnet.manifest.json"), "utf-8"));
    const bucket = manifest.content.buckets[0];
    expect(bucket.file_count).toBe(2); // index.html + rin.png

    // Check nested index
    const rootHash = bucket.index_hash.split(":")[1];
    const rootIndex = decodeBucketIndex(new Uint8Array(await readFile(getShardedPath(TEST_STORAGE, rootHash))));
    const imgEntry = rootIndex.entries.find((e: any) => e.name === "images");

    const imgHash = imgEntry!.hash.split(":")[1]!;
    const imgIndex = decodeBucketIndex(new Uint8Array(await readFile(getShardedPath(TEST_STORAGE, imgHash))));

    expect(imgIndex.entries.find((e: any) => e.name === "miku.png")).toBeUndefined();
    expect(imgIndex.entries.find((e: any) => e.name === "rin.png")).toBeDefined();
  });

  it("should return false if the resource does not exist", async () => {
    const path = `non-existent.txt`;
    const result = await unpublishAction(path, TEST_STORAGE, { domain: TEST_DOMAIN, key: TEST_KEY });
    expect(result).toBe(false);
  });

  it("should persist the bucket as empty if all contents are unpublished", async () => {
    // 1. Remove images
    await unpublishAction(`images`, TEST_STORAGE, { domain: TEST_DOMAIN, key: TEST_KEY });
    // 2. Remove index.html
    await unpublishAction(`index.html`, TEST_STORAGE, { domain: TEST_DOMAIN, key: TEST_KEY });

    const manifest = JSON.parse(await readFile(join(TEST_STORAGE, "neusnet.manifest.json"), "utf-8"));
    expect(manifest.content.buckets.length).toBe(1);
    expect(manifest.content.buckets[0].file_count).toBe(0);
  });

  it("should remove the entire bucket if root path is unpublished", async () => {
    const path = `/`;
    const result = await unpublishAction(path, TEST_STORAGE, { domain: TEST_DOMAIN, key: TEST_KEY });

    expect(result).toBe(true);
    const manifest = JSON.parse(await readFile(join(TEST_STORAGE, "neusnet.manifest.json"), "utf-8"));
    expect(manifest.content.buckets.length).toBe(0);
  });
});

function getShardedPath(storageRoot: string, hash: string): string {
  return join(
    storageRoot,
    "pool",
    "sha256",
    hash.substring(0, 2),
    hash.substring(2, 4),
    hash.substring(4, 6),
    hash
  );
}
