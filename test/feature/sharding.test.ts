import { describe, expect, test } from "bun:test";
import { mkdir, rm } from "fs/promises";
import { join } from "path";
import { createBucketIndex } from "../../src/core/manifest";
import { getPoolPath, commitBucketIndex } from "../../src/core/storage";
import { decodeBucketIndex } from "../../src/core/flatbuffers/codec";
import type { BucketIndex } from "../../src/types/protocol";

describe("Merkle Sharding Architecture", () => {
  test("createBucketIndex should be deterministic and sorted", () => {
    const draft: any = { // Use any briefly to avoid TS complaining during the switch
      id: "music",
      path: "/music",
      entries: [ // Change 'files' to 'entries'
        { name: "zebra.mp3", type: "file", hash: "sha256:1", size: 10, modified: "..." },
        { name: "apple.mp3", type: "file", hash: "sha256:2", size: 5, modified: "..." },
      ]
    };

    const index = createBucketIndex(draft);

    expect(index.entries[0]?.name).toBe("apple.mp3");
    expect(index.bucket_id).toBe("music");
  });
});

describe("Merkle Sharding Architecture", () => {
  test("storeBucketIndexAsBlob should create a valid binary shard in the pool", async () => {
    const tempStorage = join(import.meta.dir, "..", "test-storage-sharding");
    await mkdir(tempStorage, { recursive: true });
    try {
      const data: BucketIndex = {
        bucket_id: "test",
        path: "/test",
        entries: [
          { name: "file.txt", type: "file", hash: "sha256:abc", size: 123, count: 1, modified: new Date().toISOString() }
        ]
      };

      // 1. Store it as binary
      const indexHash = await commitBucketIndex(data, tempStorage);
      const cleanHash = indexHash.replace("sha256:", "");

      // 2. Predict the path
      const expectedPath = getPoolPath(cleanHash, tempStorage);
      const file = Bun.file(expectedPath);

      // 3. Verify it exists and is correct binary
      expect(await file.exists()).toBe(true);

      const buffer = new Uint8Array(await file.arrayBuffer());
      const recoveredData = decodeBucketIndex(buffer);

      expect(recoveredData.bucket_id).toBe("test");
      expect(recoveredData.entries[0]?.name).toBe("file.txt");

      console.log(` Round-trip binary verified: ${indexHash} -> ${expectedPath}`);
    } finally {
      // Cleanup after test
      await rm(tempStorage, { recursive: true, force: true });
    }
  });
});
