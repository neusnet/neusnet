import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, rm } from "fs/promises";
import { join } from "path";
import { encodeBucketIndex } from "../../src/core/flatbuffers/codec";
import { ingestObject } from "../../src/core/ingest";
import { generateKeyPair } from "../../src/core/keys";
import { createManifest } from "../../src/core/manifest";
import { resolveProtocolPath } from "../../src/core/resolve";
import { getPoolPath, loadBucketIndex } from "../../src/core/storage";

describe("Merkle DAG Integrity", () => {
  const testRoot = join(import.meta.dir, "..", "test-integrity-root");
  const storageRoot = join(testRoot, "storage");
  const sourceFolder = join(testRoot, "source");

  beforeEach(async () => {
    await mkdir(testRoot, { recursive: true });
    await mkdir(storageRoot, { recursive: true });
    await mkdir(sourceFolder, { recursive: true });
  });

  afterEach(async () => {
    await rm(testRoot, { recursive: true, force: true });
  });

  test("should detect corruption in a nested Merkle node", async () => {
    // 1. Setup a deeply nested structure: /media/photos/vacation.jpg
    const photoDir = join(sourceFolder, "media", "photos");
    await mkdir(photoDir, { recursive: true });
    await Bun.write(join(photoDir, "vacation.jpg"), "photo bytes");

    // 2. Ingest the root folder
    const ignoreList = new Set<string>();
    const bucketId = "vault";
    // Ingest 'source' as the bucket root
    const result = await ingestObject(sourceFolder, "directory", bucketId, storageRoot, "/", ignoreList);

    // 3. Create Manifest pointing to 'source' as "/"
    const keys = generateKeyPair();
    const manifest = createManifest("example.local", [{
      id: bucketId,
      path: "", // Root
      index_hash: result.hash,
      total_size: result.size,
      file_count: result.count
    }], keys.privateKey);

    // 4. Verify baseline resolution: /media/photos/vacation.jpg
    const meta = await resolveProtocolPath(manifest, "/media/photos/vacation.jpg", storageRoot);
    expect(meta).not.toBeNull();
    expect(meta?.hash).toBeDefined();

    // 5. CORRUPT: Mangle the 'photos' index blob
    // Strategy:
    // - Peek into Root Index to find 'media' hash
    // - Peek into 'media' Index to find 'photos' hash
    // - Rewrite 'photos' blob with fake content
    const rootIndex = await loadBucketIndex(result.hash, storageRoot);
    const mediaEntry = rootIndex.entries.find((e: any) => e.name === "media");
    const mediaIndex = await loadBucketIndex(mediaEntry!.hash, storageRoot);
    const photosEntry = mediaIndex.entries.find((e: any) => e.name === "photos");
    const [___, photosHash] = photosEntry!.hash.split(":");

    const photosIndexPath = getPoolPath(photosHash!, storageRoot);

    // Mangle the photos index to claim a different file hash
    // Mangle the photos index using binary encoder
    const mangledContent = encodeBucketIndex({
      bucket_id: bucketId,
      path: "/media/photos",
      entries: [
        {
          name: "vacation.jpg",
          type: "file",
          hash: "sha256:corrupted-file-hash",
          size: 1234,
          count: 1, // count is required
          modified: new Date().toISOString()
        }
      ]
    });
    await Bun.write(photosIndexPath, mangledContent);

    // 6. Attempt resolution
    // The resolver verifies the hash of each index blob during traversal.
    // Since the 'photos' index was mangled, the integrity check throws — not
    // returns null — so callers can distinguish corruption from "not found".
    await expect(resolveProtocolPath(manifest, "/media/photos/vacation.jpg", storageRoot))
      .rejects.toThrow("Merkle Integrity Violation");
  });

  test("should correctly ingest and resolve a single file as a bucket root", async () => {
    // 1. Setup a single file
    const standaloneFile = join(testRoot, "standalone.iso");
    const content = "binary iso data";
    await Bun.write(standaloneFile, content);

    // 2. Ingest as 'file'
    const ignoreList = new Set<string>();
    const bucketId = "isos";
    const result = await ingestObject(standaloneFile, "file", bucketId, storageRoot, "/", ignoreList);

    // 3. Verify Metrics
    expect(result.count).toBe(1);
    expect(result.size).toBe(content.length);

    // 4. Verify Index Structure
    // The system must wrap the file in an index to maintain protocol consistency.
    const rootIndex = await loadBucketIndex(result.hash, storageRoot);
    expect(rootIndex.entries.length).toBe(1);
    const entry = rootIndex.entries[0];
    expect(entry!.type).toBe("file");
    expect(entry!.name).toBe("standalone.iso");
    expect(entry!.size).toBe(content.length);
  });
});
