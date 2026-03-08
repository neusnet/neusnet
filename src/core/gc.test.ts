import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync } from "fs";
import { mkdir as mkdirP, writeFile as writeFileP } from "fs/promises";
import { join } from "path";
import { MANIFEST_FILENAME, ORPHANS_FILENAME } from "./constants";
import { GarbageCollector } from "./gc";
import { getPoolPath } from "./utils/sharding";

const TEST_STORAGE = join(import.meta.dir, "tmp-gc-test");

describe("Garbage Collector Integrity", () => {

  beforeEach(async () => {
    if (existsSync(TEST_STORAGE)) {
      const { rmSync } = await import("fs");
      rmSync(TEST_STORAGE, { recursive: true, force: true });
    }
    await mkdirP(TEST_STORAGE, { recursive: true });
    await mkdirP(join(TEST_STORAGE, "pool/sha256"), { recursive: true });
  });

  afterEach(async () => {
    if (existsSync(TEST_STORAGE)) {
      const { rmSync } = await import("fs");
      rmSync(TEST_STORAGE, { recursive: true, force: true });
    }
  });

  test("Should identify and prune orphans correctly", async () => {
    // 1. SETUP: Create a live file
    const liveHash = "a".repeat(64);
    const livePath = getPoolPath(liveHash, TEST_STORAGE);
    await mkdirP(join(livePath, ".."), { recursive: true });
    await writeFileP(livePath, "live content");

    // 2. SETUP: Create an orphan file
    const orphanHash = "b".repeat(64);
    const orphanPath = getPoolPath(orphanHash, TEST_STORAGE);
    await mkdirP(join(orphanPath, ".."), { recursive: true });
    await writeFileP(orphanPath, "orphan content");

    // 3. SETUP: Create a manifest that references the live hash
    const manifest = {
      spec_version: "1.0",
      domain: "test.neus",
      signature: "mock",
      content: {
        metadata: {
          title: "test",
          timestamp: Date.now(),
          updated: new Date().toISOString()
        },
        buckets: [
          {
            id: "root",
            path: "/",
            index_hash: liveHash,
            total_size: 12,
            file_count: 1
          }
        ],
        relays: []
      }
    };
    await writeFileP(join(TEST_STORAGE, MANIFEST_FILENAME), JSON.stringify(manifest));

    // 4. ACTION: Run Discovery
    const gc = new GarbageCollector(TEST_STORAGE);
    const trackedCount = await gc.collectLiveHashes();

    expect(trackedCount).toBe(1);
    expect(gc.isComplete).toBe(true);

    // 5. ACTION: Run Audit (Reconcile without prune)
    const auditResult = await gc.reconcile({ prune: false });

    expect(auditResult.orphansFound).toBe(1);
    expect(auditResult.filesDeleted).toBe(0);
    expect(existsSync(join(TEST_STORAGE, ORPHANS_FILENAME))).toBe(true);

    // 6. ACTION: Run Prune
    const pruneResult = await gc.reconcile({ prune: true });

    expect(pruneResult.filesDeleted).toBe(1);
    expect(existsSync(orphanPath)).toBe(false);
    expect(existsSync(livePath)).toBe(true);

    // 7. VERIFY: Shard Hygiene (Bottom-up cleanup)
    // The shard folders for the orphan should be gone if empty
    const orphanShard = join(orphanPath, "..");
    expect(existsSync(orphanShard)).toBe(false);
  });

  test("Should handle incomplete Merkle-DAG safely", async () => {
    // Setup a manifest referencing a missing index
    const missingHash = "c".repeat(64);
    const manifest = {
      spec_version: "1.0",
      domain: "test.neus",
      signature: "mock",
      content: {
        metadata: {
          title: "test",
          timestamp: Date.now(),
          updated: new Date().toISOString()
        },
        buckets: [{ id: "root", path: "/", index_hash: missingHash, total_size: 0, file_count: 0 }],
        relays: []
      }
    };
    // Setup an orphan to trigger ledger creation
    const orphanHash = "d".repeat(64);
    const orphanPath = getPoolPath(orphanHash, TEST_STORAGE);
    await mkdirP(join(orphanPath, ".."), { recursive: true });
    await writeFileP(orphanPath, "orphan");

    await writeFileP(join(TEST_STORAGE, MANIFEST_FILENAME), JSON.stringify(manifest));

    const gc = new GarbageCollector(TEST_STORAGE);
    await gc.collectLiveHashes();

    expect(gc.isComplete).toBe(false);

    const orphanLedger = join(TEST_STORAGE, ORPHANS_FILENAME);
    await gc.reconcile({ prune: false });

    const ledgerContent = JSON.parse(await Bun.file(orphanLedger).text());
    expect(ledgerContent.complete_run).toBe(false);
  });
});
