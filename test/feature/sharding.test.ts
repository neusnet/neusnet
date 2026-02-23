import { describe, expect, test } from "bun:test";
import { mkdir, rm } from "fs/promises";
import { createBucketIndex } from "../../src/core/manifest";
import { getPoolPath, storeJsonAsBlob } from "../../src/core/storage";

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
  test("storeJsonAsBlob should create a valid hashed JSON blob in the pool", async () => {
    const tempStorage = "./test-storage";
    await mkdir(tempStorage, { recursive: true });
    try {
      const data = { hello: "Neusnet", sharded: true };

      // 1. Store it
      const indexHash = await storeJsonAsBlob(data, tempStorage);
      const cleanHash = indexHash.replace("sha256:", "");

      // 2. Predict the path
      const expectedPath = getPoolPath(cleanHash, tempStorage);
      const file = Bun.file(expectedPath);

      // 3. Verify it exists and is correct
      expect(await file.exists()).toBe(true);

      const recoveredData = await file.json();
      expect(recoveredData.hello).toBe("Neusnet");
      expect(recoveredData.sharded).toBe(true);

      console.log(` Round-trip verified: ${indexHash} -> ${expectedPath}`);
    } finally {
      // Cleanup after test
      await rm(tempStorage, { recursive: true, force: true });
    }
  });
});
