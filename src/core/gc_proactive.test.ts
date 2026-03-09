import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { ORPHANS_FILENAME } from "./constants";
import { GarbageCollector } from "./gc";
import { commitBucketIndex } from "./storage";
import { unpublishPath } from "./unpublish";

const TEST_STORAGE = join(import.meta.dir, "../../tmp/test-gc-proactive");

describe("Proactive GC Ledger Integration", () => {
  beforeEach(() => {
    if (existsSync(TEST_STORAGE)) rmSync(TEST_STORAGE, { recursive: true, force: true });
    mkdirSync(TEST_STORAGE, { recursive: true });
    mkdirSync(join(TEST_STORAGE, "pool"), { recursive: true });
  });

  afterEach(() => {
    rmSync(TEST_STORAGE, { recursive: true, force: true });
  });

  test("unpublish seeds orphan candidates correctly", async () => {
    // 1. Setup a dummy bucket index with some files
    const file1Hash = "sha256:1111111111111111111111111111111111111111111111111111111111111111";
    const file2Hash = "sha256:2222222222222222222222222222222222222222222222222222222222222222";

    // Create dummy files in pool
    const shard1 = join(TEST_STORAGE, "pool/sha256/11/11/11");
    mkdirSync(shard1, { recursive: true });
    writeFileSync(join(shard1, "11111111111111111111111111111111111111111111111111111111"), "content1");

    const shard2 = join(TEST_STORAGE, "pool/sha256/22/22/22");
    mkdirSync(shard2, { recursive: true });
    writeFileSync(join(shard2, "22222222222222222222222222222222222222222222222222222222"), "content2");

    const index = {
      bucket_id: "test-bucket",
      path: "/",
      version: "1.0",
      entries: [
        { name: "file1.txt", hash: file1Hash, size: 8, type: "file", modified: new Date().toISOString(), count: 1 },
        { name: "file2.txt", hash: file2Hash, size: 8, type: "file", modified: new Date().toISOString(), count: 1 }
      ]
    };

    const indexHash = await commitBucketIndex(index as any, TEST_STORAGE);

    // 2. Unpublish file1.txt
    const gc = new GarbageCollector(TEST_STORAGE);
    const result = await unpublishPath(indexHash, ["file1.txt"], TEST_STORAGE, "test-bucket", "/");

    // 3. Register candidates (as the CLI would)
    if (result.candidates.length > 0) {
      await gc.registerCandidates(result.candidates);
    }

    // 4. Verify orphans.json
    const ledgerPath = join(TEST_STORAGE, ORPHANS_FILENAME);
    expect(existsSync(ledgerPath)).toBe(true);

    const ledger = await Bun.file(ledgerPath).json();
    expect(ledger.candidates).toBeDefined();
    expect(ledger.candidates.some((c: any) => c.hash === file1Hash)).toBe(true);
    expect(ledger.candidates.some((c: any) => c.name === "file1.txt")).toBe(true);

    // The old index node should also be a candidate
    expect(ledger.candidates.some((c: any) => c.hash === indexHash)).toBe(true);
  });

  test("reconcileTrusted identifies orphans from candidates (Zero-Lookup)", async () => {
    // 1. Setup ledger with a candidate
    const orphanHash = "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const ledgerData = {
      generated: new Date().toISOString(),
      candidates: [
        { hash: orphanHash, name: "abandoned.txt", size: 1024 }
      ]
    };
    const ledgerPath = join(TEST_STORAGE, ORPHANS_FILENAME);
    writeFileSync(ledgerPath, JSON.stringify(ledgerData, null, 2));

    // Create the orphan file in pool to simulate existence
    const shard = join(TEST_STORAGE, "pool/sha256/aa/aa/aa");
    mkdirSync(shard, { recursive: true });
    writeFileSync(join(shard, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"), "junk");

    // 2. Setup GC
    const gc = new GarbageCollector(TEST_STORAGE);

    // 3. Run reconcile --trust (Should perform ZERO lookups)
    const gcResult = await gc.reconcile({ trust: true });

    // 4. Verify
    expect(gcResult.orphansFound).toBe(1);
    expect(gcResult.orphans![0]!.hash).toBe(orphanHash);
    expect(gcResult.orphans![0]!.name).toBe("abandoned.txt");
  });

  test("reconcileFromLedger warns but proceeds on stale ledger during dry-run", async () => {
    // 1. Setup ledger
    const ledgerPath = join(TEST_STORAGE, ORPHANS_FILENAME);
    const oldTime = new Date(Date.now() - 10000).toISOString();
    writeFileSync(ledgerPath, JSON.stringify({
      generated: oldTime,
      orphans: [{ hash: "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", size: 100 }]
    }, null, 2));

    // 2. Make manifest "stale" (newer than ledger)
    const manifestPath = join(TEST_STORAGE, "neusnet.manifest.json");
    writeFileSync(manifestPath, JSON.stringify({ version: "1.0", content: { buckets: [] } }));

    const gc = new GarbageCollector(TEST_STORAGE);

    // 3. Dry run should NOT throw
    await expect(gc.reconcile({ dryRun: true })).resolves.toBeDefined();

    // 4. Prune SHOULD throw
    await expect(gc.reconcile({ prune: true })).rejects.toThrow(/Stale Ledger Detected/);
  });
});
