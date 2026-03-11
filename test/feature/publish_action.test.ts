import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import { join } from "path";
import { publishAction } from "../../src/cli/publish/publish";
import { decodeBucketIndex } from "../../src/core/flatbuffers/codec";

describe("CLI Publish Action", () => {
  const TEST_ROOT = "/tmp/test-publish-action";
  const TEST_STORAGE = join(TEST_ROOT, "storage");
  const SOURCE_DIR = join(TEST_ROOT, "source");
  const TEST_KEY = "1122334455667788990011223344556677889900112233445566778899001122";
  const TEST_DOMAIN = "test.neus";

  beforeEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
    await mkdir(TEST_STORAGE, { recursive: true });
    await mkdir(SOURCE_DIR, { recursive: true });
  });

  afterEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
  });

  it("should publish a directory and generate a valid signed manifest", async () => {
    // 1. Create source files
    const file1Path = join(SOURCE_DIR, "index.html");
    const file2Path = join(SOURCE_DIR, "styles.css");
    await writeFile(file1Path, "<h1>Hello Neusnet</h1>");
    await writeFile(file2Path, "body { color: teal; }");

    // 2. Execute publish action
    await publishAction(SOURCE_DIR, {
      bucket: "root",
      path: "/",
      storageRoot: TEST_STORAGE,
      domain: TEST_DOMAIN,
      key: TEST_KEY
    });

    // 3. Verify manifest existence
    const manifestPath = join(TEST_STORAGE, "neusnet.manifest.json");
    expect(existsSync(manifestPath)).toBe(true);

    // 4. Verify manifest content
    const manifestContent = JSON.parse(await readFile(manifestPath, "utf-8"));
    expect(manifestContent.domain).toBe(TEST_DOMAIN);
    expect(manifestContent.content.buckets.length).toBe(1);
    expect(manifestContent.content.buckets[0].id).toBe("root");

    const indexHash = manifestContent.content.buckets[0].index_hash;
    expect(indexHash).toBeDefined();
    expect(indexHash.startsWith("sha256:")).toBe(true);

    // 5. Verify index blob in pool
    const hash = indexHash.split(":")[1];
    const shardedPath = join(
      TEST_STORAGE,
      "pool",
      "sha256",
      hash.substring(0, 2),
      hash.substring(2, 4),
      hash.substring(4, 6),
      hash
    );
    expect(existsSync(shardedPath)).toBe(true);

    const indexContent = decodeBucketIndex(new Uint8Array(await readFile(shardedPath)));
    expect(indexContent.entries.length).toBe(2);
    const entryNames = indexContent.entries.map((e: any) => e.name);
    expect(entryNames).toContain("index.html");
    expect(entryNames).toContain("styles.css");

    // 6. Verify signature exists and looks valid (64 hex chars = 128 chars)
    expect(manifestContent.signature).toHaveLength(128);
    expect(/^[0-9a-f]+$/.test(manifestContent.signature)).toBe(true);
  });

  it("should handle nested directories (Session 8 Merkle-DAG)", async () => {
    // 1. Create nested structure
    const assetsDir = join(SOURCE_DIR, "assets");
    await mkdir(assetsDir);
    await writeFile(join(SOURCE_DIR, "index.html"), "home");
    await writeFile(join(assetsDir, "logo.png"), "fake-binary-data");

    // 2. Execute publish action
    await publishAction(SOURCE_DIR, {
      bucket: "app",
      path: "/v1",
      storageRoot: TEST_STORAGE,
      domain: TEST_DOMAIN,
      key: TEST_KEY
    });

    // 3. Verify manifest
    const manifestContent = JSON.parse(await readFile(join(TEST_STORAGE, "neusnet.manifest.json"), "utf-8"));
    expect(manifestContent.content.buckets[0].path).toBe("app");

    // 4. Verify nested index
    const rootIndexHash = manifestContent.content.buckets[0].index_hash;
    const rootHash = rootIndexHash.split(":")[1];
    const rootIndexPath = join(
      TEST_STORAGE,
      "pool",
      "sha256",
      rootHash.substring(0, 2),
      rootHash.substring(2, 4),
      rootHash.substring(4, 6),
      rootHash
    );
    const rootIndex = decodeBucketIndex(new Uint8Array(await readFile(rootIndexPath)));

    const v1Entry = rootIndex.entries.find((e: any) => e.name === "v1");
    expect(v1Entry).toBeDefined();

    // Now get v1's index to find assets
    const v1Hash = v1Entry!.hash.split(":")[1]!;
    const v1IndexPath = join(
      TEST_STORAGE,
      "pool",
      "sha256",
      v1Hash.substring(0, 2),
      v1Hash.substring(2, 4),
      v1Hash.substring(4, 6),
      v1Hash
    );
    const v1Index = decodeBucketIndex(new Uint8Array(await readFile(v1IndexPath)));

    const assetsEntry = v1Index.entries.find((e: any) => e.name === "assets");
    expect(assetsEntry).toBeDefined();
    expect(assetsEntry!.type).toBe("directory");
    expect(assetsEntry!.hash).toBeDefined();

    // 5. Verify the assets index blob exists
    const aHash = assetsEntry!.hash.split(":")[1]!;
    const assetsIndexPath = join(
      TEST_STORAGE,
      "pool",
      "sha256",
      aHash.substring(0, 2),
      aHash.substring(2, 4),
      aHash.substring(4, 6),
      aHash
    );
    expect(existsSync(assetsIndexPath)).toBe(true);

    const assetsIndex = decodeBucketIndex(new Uint8Array(await readFile(assetsIndexPath)));
    expect(assetsIndex.entries.find((e: any) => e.name === "logo.png")).toBeDefined();
  });

  it("should merge new buckets into existing manifest", async () => {
    // 1. First publish
    await writeFile(join(SOURCE_DIR, "file1.txt"), "content1");
    await publishAction(SOURCE_DIR, {
      bucket: "b1",
      path: "/p1",
      storageRoot: TEST_STORAGE,
      domain: TEST_DOMAIN,
      key: TEST_KEY
    });

    // 2. Second publish (different bucket)
    const source2 = join(TEST_ROOT, "source2");
    await mkdir(source2);
    await writeFile(join(source2, "file2.txt"), "content2");
    await publishAction(source2, {
      bucket: "b2",
      path: "/p2",
      storageRoot: TEST_STORAGE,
      domain: TEST_DOMAIN,
      key: TEST_KEY
    });

    // 3. Verify both buckets exist in manifest
    const manifestContent = JSON.parse(await readFile(join(TEST_STORAGE, "neusnet.manifest.json"), "utf-8"));
    expect(manifestContent.content.buckets).toHaveLength(2);
    const bucketIds = manifestContent.content.buckets.map((b: any) => b.id);
    expect(bucketIds).toContain("b1");
    expect(bucketIds).toContain("b2");
  });
});
