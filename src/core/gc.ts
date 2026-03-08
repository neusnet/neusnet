import { existsSync } from "fs";
import { readdir, rmdir, unlink, writeFile } from "fs/promises";
import { join } from "path";
import type { GCResult } from "../types";
import { MANIFEST_FILENAME, ORPHANS_FILENAME } from "./constants";
import { sanitizeHash } from "./hash";
import { loadManifest } from "./manifest";
import { getPoolPath, loadBucketIndex } from "./storage";

/**
 * Recursively traverses a Merkle tree from a root index hash
 *  and adds all discovered hashes to the live set.
 *
 * @param rootHash
 * @param storageRoot
 * @param liveSet
 */
async function markhashesFromRoot(
  rootHash: string,
  storageRoot: string,
  liveSet: Set<string>
): Promise<boolean> {
  const queue: string[] = [rootHash];
  let isComplete = true;

  while (queue.length > 0) {
    const currentHash = queue.shift()!;
    const cleanHash = sanitizeHash(currentHash);
    if (liveSet.has(cleanHash)) continue; // Avoid redundant cycles

    // 1. Mark the current entity (could be a file or directory index)
    liveSet.add(cleanHash);

    // 2. SAFETY CHECK: If the file is missing from the pool, the sync is incomplete.
    // Unable to proceed with recursive traversal, so the need to flag the parity error.
    const path = getPoolPath(cleanHash, storageRoot);
    if (!existsSync(path)) {
      isComplete = false;
      continue;
    }

    // 3. Try to load it as a Directory Index
    // If successful, it's a directory then traverse its children
    try {
      const index = await loadBucketIndex(cleanHash, storageRoot);
      for (const entry of index.entries) {
        queue.push(entry.hash);
      }
    } catch (err: unknown) {
      // If loadBucketIndex fails but the file exists, it's a leaf node (file blob).
      // Protocol Logic: No children to traverse.
    }
  }

  return isComplete;
}

/**
 * Garbage Collector
 */
export class GarbageCollector {
  private liveSet = new Set<string>();
  private _isComplete = true;

  constructor(
    private storageRoot: string
  ) {}

  /**
   * Returns true if the last GC run was complete (no missing nodes).
   */
  public get isComplete(): boolean {
    return this._isComplete;
  }

  /**
   * Mark all references hashes as live
   *
   * @returns {number} The number of live hashes
   */
  async collectLiveHashes(): Promise<number> {
    const manifestPaths = await this.getManifestPaths();

    // 3. Traversal
    for (const path of manifestPaths) {
      const manifest = await loadManifest(path, "");
      if (!manifest) continue;
      for (const bucket of manifest.content.buckets) {
        const branchComplete = await markhashesFromRoot(bucket.index_hash, this.storageRoot, this.liveSet);
        if (!branchComplete) {
          this._isComplete = false;
        }
      }
    }

    return this.liveSet.size;
  }

  /**
   * Reconcile and prune
   *
   * This is the final phase of the garbage collection process.
   * It reconciles the live set with the pool and prunes any orphans.
   *
   * @param options
   * @returns {GCResult}
   */
  async reconcile(
    options: {
      prune?: boolean,
      dryRun?: boolean
    } = {}):
    Promise<GCResult> {
    // HIGH-SPEED PATH: If we are pruning or simulating, and a ledger exists, use it.
    if (options.prune || options.dryRun) {
      const ledgerPath = join(this.storageRoot, ORPHANS_FILENAME);
      if (existsSync(ledgerPath)) {
        return this.reconcileFromLedger(ledgerPath, options.prune || false);
      }
    }

    // STANDARD PATH: Full crawl (Audit mode or missing ledger)
    return this.reconcileFullCrawl(options);
  }

  /**
   * Performs a high-speed reconciliation using a pre-existing orphan ledger.
   *
   * @param ledgerPath
   * @param prune
   * @returns {GCResult}
   */
  private async reconcileFromLedger(
    ledgerPath: string,
    prune: boolean
  ): Promise<GCResult> {
    const file = Bun.file(ledgerPath);
    const data = await file.json();
    const ledgerGenerated = new Date(data.generated).getTime();

    // STATE PARITY SAFETY: Check if any manifest has been updated since the audit
    const manifestPaths = await this.getManifestPaths();
    for (const path of manifestPaths) {
      const stats = await Bun.file(path).stat();
      if (stats.mtime.getTime() > ledgerGenerated) {
        throw new Error(
          `Stale Ledger Detected: Manifest at ${path} has been updated since the last audit. ` +
          `Please run a fresh 'neus gc' to reconcile the state before pruning.`
        );
      }
    }

    const result: GCResult = {
      liveHashes: data.live_hashes || 0,
      orphansFound: data.orphans.length,
      bytesReclaimable: data.size || 0,
      filesDeleted: 0
    };

    if (prune) {
      for (const hash of data.orphans) {
        const fullPath = getPoolPath(hash, this.storageRoot);
        if (existsSync(fullPath)) {
          await unlink(fullPath);
          result.filesDeleted++;

          // Bottom-up Shard Hygiene (ab/cd/ef)
          let current = join(fullPath, "..");
          for (let i = 0; i < 3; i++) {
            try {
              await rmdir(current);
              current = join(current, "..");
            } catch (e) { break; } // Dir not empty
          }
        }
      }
      // Delete the ledger after a successful prune
      try { await unlink(ledgerPath); } catch (e) {}
    }

    return result;
  }

  /**
   * Performs the standard O(N) pool crawl to identify orphans.
   *
   * This is the slowest path, but it is the most accurate.
   * @param options
   * @returns {GCResult}
   */
  private async reconcileFullCrawl(
    options: {
      prune?: boolean,
      dryRun?: boolean
    }
  ): Promise<GCResult> {
    const result: GCResult = {
      liveHashes: this.liveSet.size,
      orphansFound: 0,
      bytesReclaimable: 0,
      filesDeleted: 0
    };

    const orphansList: string[] = [];
    const poolRoot = join(this.storageRoot, "pool", "sha256");
    if (!existsSync(poolRoot)) return result;

    const walk = async (currentDir: string, depth: number) => {
      const entries = await readdir(currentDir, { withFileTypes: true });

      for (const entry of entries) {
        const fullPath = join(currentDir, entry.name);

        if (entry.isDirectory() && depth < 3) {
          await walk(fullPath, depth + 1);
          if (options.prune) {
            try { await rmdir(fullPath); } catch (e) {}
          }
        }
        else if (entry.isFile() && depth === 3) {
          if (!this.liveSet.has(entry.name)) {
            const fstat = await Bun.file(fullPath).stat();
            result.orphansFound++;
            result.bytesReclaimable += fstat.size;
            orphansList.push(entry.name);

            if (options.prune) {
              await unlink(fullPath);
              result.filesDeleted++;
            }
          }
        }
      }
    };

    await walk(poolRoot, 0);

    if (orphansList.length > 0 && !options.prune && !options.dryRun) {
      const ledgerPath = join(this.storageRoot, ORPHANS_FILENAME);
      await writeFile(ledgerPath, JSON.stringify({
        generated: new Date().toISOString(),
        live_hashes: result.liveHashes,
        count: result.orphansFound,
        size: result.bytesReclaimable,
        complete_run: this._isComplete,
        orphans: orphansList,
      }, null, 2));
    }

    return result;
  }

  /**
   * Discovers all manifests (local and mirrored) in the storage root.
   *
   * @returns {string[]} Array of manifest paths
   */
  private async getManifestPaths(): Promise<string[]> {
    const paths: string[] = [];

    // 1. Local Root
    const local = join(this.storageRoot, MANIFEST_FILENAME);
    if (existsSync(local)) {
      paths.push(local);
    }

    // 2. Mirror Roots
    const mirrorDir = join(this.storageRoot, "mirror");
    if (existsSync(mirrorDir)) {
      try {
        const domains = await readdir(mirrorDir);
        for (const domain of domains) {
          const path = join(mirrorDir, domain, MANIFEST_FILENAME);
          if (existsSync(path)) {
            paths.push(path);
          }
        }
      } catch (e) {}
    }

    return paths;
  }
}