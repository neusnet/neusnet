import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { mkdir as mkdirP, writeFile as writeFileP } from "fs/promises";
import { join } from "path";
import { MANIFEST_FILENAME, ORPHANS_FILENAME } from "./constants";
import { GarbageCollector } from "./gc";
import { commitBucketIndex } from "./storage";
import { unpublishPath } from "./unpublish";
import { getPoolPath } from "./utils/sharding";

const TEST_STORAGE = join(import.meta.dir, "tmp-gc-test");
const TEST_STORAGE_PROACTIVE = join(import.meta.dir, "../../tmp/test-gc-proactive");

// ---------------------------------------------------------------------------
// Standard GC Pipeline
// ---------------------------------------------------------------------------

describe("Garbage Collector Integrity", () => {

  beforeEach(async () => {
    if (existsSync(TEST_STORAGE)) rmSync(TEST_STORAGE, { recursive: true, force: true });
    await mkdirP(TEST_STORAGE, { recursive: true });
    await mkdirP(join(TEST_STORAGE, "pool/sha256"), { recursive: true });
  });

  afterEach(async () => {
    if (existsSync(TEST_STORAGE)) rmSync(TEST_STORAGE, { recursive: true, force: true });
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

  const writeRootManifest = (indexHash: string) =>
    writeFileP(join(TEST_STORAGE, MANIFEST_FILENAME), JSON.stringify({
      spec_version: "1.0",
      domain: "test.neus",
      signature: "mock",
      content: {
        metadata: { title: "test", timestamp: Date.now(), updated: new Date().toISOString() },
        buckets: [{ id: "root", path: "/", index_hash: indexHash, total_size: 0, file_count: 1 }],
        relays: []
      }
    }));

  const fileEntry = (hash: string) => ({
    name: "big.bin", type: "file" as const, hash, size: 1, count: 1, modified: new Date().toISOString()
  });

  test("Should not traverse file blobs as directory indexes", async () => {
    // A file whose bytes happen to decode as an index pointing at a missing hash.
    // Traversing it would flag the DAG incomplete; a leaf must only be checked for presence.
    const looksLikeIndex = await commitBucketIndex(
      { bucket_id: "x", path: "x", entries: [fileEntry("e".repeat(64))] },
      TEST_STORAGE
    );
    const root = await commitBucketIndex(
      { bucket_id: "root", path: "/", entries: [fileEntry(looksLikeIndex)] },
      TEST_STORAGE
    );
    await writeRootManifest(root);

    const gc = new GarbageCollector(TEST_STORAGE);
    const tracked = await gc.collectLiveHashes();

    expect(tracked).toBe(2); // root index + file blob, nothing beyond
    expect(gc.isComplete).toBe(true);
  });

  test("Should flag the DAG incomplete when a file blob is missing", async () => {
    const root = await commitBucketIndex(
      { bucket_id: "root", path: "/", entries: [fileEntry("f".repeat(64))] },
      TEST_STORAGE
    );
    await writeRootManifest(root);

    const gc = new GarbageCollector(TEST_STORAGE);
    await gc.collectLiveHashes();

    expect(gc.isComplete).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Proactive / Trusted GC Path
// ---------------------------------------------------------------------------

describe("Proactive GC Ledger Integration", () => {
  beforeEach(() => {
    if (existsSync(TEST_STORAGE_PROACTIVE)) rmSync(TEST_STORAGE_PROACTIVE, { recursive: true, force: true });
    mkdirSync(TEST_STORAGE_PROACTIVE, { recursive: true });
    mkdirSync(join(TEST_STORAGE_PROACTIVE, "pool"), { recursive: true });
  });

  afterEach(() => {
    rmSync(TEST_STORAGE_PROACTIVE, { recursive: true, force: true });
  });

  test("unpublish seeds orphan candidates correctly", async () => {
    // 1. Setup a dummy bucket index with some files
    const file1Hash = "sha256:1111111111111111111111111111111111111111111111111111111111111111";
    const file2Hash = "sha256:2222222222222222222222222222222222222222222222222222222222222222";

    // Create dummy files in pool
    const shard1 = join(TEST_STORAGE_PROACTIVE, "pool/sha256/11/11/11");
    mkdirSync(shard1, { recursive: true });
    writeFileSync(join(shard1, "11111111111111111111111111111111111111111111111111111111"), "content1");

    const shard2 = join(TEST_STORAGE_PROACTIVE, "pool/sha256/22/22/22");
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

    const indexHash = await commitBucketIndex(index as any, TEST_STORAGE_PROACTIVE);

    // 2. Unpublish file1.txt
    const gc = new GarbageCollector(TEST_STORAGE_PROACTIVE);
    const result = await unpublishPath(indexHash, ["file1.txt"], TEST_STORAGE_PROACTIVE, "test-bucket", "/");

    // 3. Register candidates (as the CLI would)
    if (result.candidates.length > 0) {
      await gc.registerCandidates(result.candidates);
    }

    // 4. Verify orphans.json
    const ledgerPath = join(TEST_STORAGE_PROACTIVE, ORPHANS_FILENAME);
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
    const ledgerPath = join(TEST_STORAGE_PROACTIVE, ORPHANS_FILENAME);
    writeFileSync(ledgerPath, JSON.stringify(ledgerData, null, 2));

    // Create the orphan file in pool to simulate existence
    const shard = join(TEST_STORAGE_PROACTIVE, "pool/sha256/aa/aa/aa");
    mkdirSync(shard, { recursive: true });
    writeFileSync(join(shard, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"), "junk");

    // 2. Setup GC
    const gc = new GarbageCollector(TEST_STORAGE_PROACTIVE);

    // 3. Run reconcile --trust (Should perform ZERO lookups)
    const gcResult = await gc.reconcile({ trust: true });

    // 4. Verify
    expect(gcResult.orphansFound).toBe(1);
    expect(gcResult.orphans![0]!.hash).toBe(orphanHash);
    expect(gcResult.orphans![0]!.name).toBe("abandoned.txt");
  });

  test("reconcileFromLedger warns but proceeds on stale ledger during dry-run", async () => {
    // 1. Setup ledger
    const ledgerPath = join(TEST_STORAGE_PROACTIVE, ORPHANS_FILENAME);
    const oldTime = new Date(Date.now() - 10000).toISOString();
    writeFileSync(ledgerPath, JSON.stringify({
      generated: oldTime,
      orphans: [{ hash: "sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", size: 100 }]
    }, null, 2));

    // 2. Make manifest "stale" (newer than ledger)
    const manifestPath = join(TEST_STORAGE_PROACTIVE, "manifest.json");
    writeFileSync(manifestPath, JSON.stringify({ version: "1.0", content: { buckets: [] } }));

    const gc = new GarbageCollector(TEST_STORAGE_PROACTIVE);

    // 3. Dry run should NOT throw
    await expect(gc.reconcile({ dryRun: true })).resolves.toBeDefined();

    // 4. Prune SHOULD throw
    await expect(gc.reconcile({ prune: true })).rejects.toThrow(/Stale Ledger Detected/);
  });
});
