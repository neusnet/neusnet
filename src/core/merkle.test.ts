import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, rm } from "fs/promises";
import { join } from "path";
import { updateMerkleDag } from "./merkle";
import { loadBucketIndex } from "./storage";

describe("Merkle DAG Traversal Edge Cases", () => {
  const testDir = join(import.meta.dir, "../../test/merkle-temp");

  const h1 = "1".repeat(64);
  const h2 = "2".repeat(64);

  beforeEach(async () => {
    await mkdir(testDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  test("builds deeply nested structure from vacuum and maintains deterministic sort", async () => {
    const res1 = await updateMerkleDag(null, "deep/nested/path/file.txt", h1, testDir, {
      size: 100,
      count: 1,
      mime_type: "text/plain"
    });

    const res2 = await updateMerkleDag(res1.hash, "deep/alpha/file.txt", h2, testDir, {
      size: 50,
      count: 1
    });

    const newRootIndex = await loadBucketIndex(res2.hash, testDir);
    const deepHash = newRootIndex.entries[0]!.hash;
    const deepIndex = await loadBucketIndex(deepHash, testDir);

    expect(deepIndex.entries.length).toBe(2);
    expect(deepIndex.entries[0]?.name).toBe("alpha");
    expect(deepIndex.entries[1]?.name).toBe("nested");
  });

  // We only replace the directory root, no weird implicit file collisions, since the underlying `updateMerkleDag` enforces directory type structure in the base case anyway.
  test("handles empty path parts (replacing root)", async () => {
     // Create a real root first so it loads without error
     const res1 = await updateMerkleDag(null, "folder", h1, testDir, { size: 10, count: 1 });
     
     const res2 = await updateMerkleDag(res1.hash, "", h2, testDir, { size: 99, count: 5 });
     expect(res2.hash).toBe(h2);
     expect(res2.size).toBe(99);
     expect(res2.count).toBe(5);
  });
});
