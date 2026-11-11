import { existsSync } from "fs";
import { readdir, rmdir, unlink } from "fs/promises";
import { join } from "path";
import type { GCResult, OrphanCandidate, UnpublishProgressEvent } from "../types";
import { MANIFEST_FILENAME, ORPHANS_FILENAME } from "./constants";
import { sanitizeHash } from "./hash";
import { loadManifest } from "./manifest";
import { getPoolPath, loadBucketIndex } from "./storage";
import { joinProtocolPaths } from "./utils/paths";

/**
 * Recursively traverses a Merkle tree from a root index hash
 *  and adds all discovered hashes to the live set.
 *
 * @param rootHash
 * @param storageRoot
 * @param liveSet
 */
/**
 * Mark all referenced hashes as live by traversing Merkle-DAGs from given roots.
 *
 * @param rootHashes Array of starting index hashes
 * @param storageRoot
 * @param liveSet
 */
async function markHashesFromRoots(
  rootHashes: string[],
  storageRoot: string,
  liveSet: Set<string>,
  onProgress?: (count: number) => void
): Promise<boolean> {
  const queue: string[] = [...new Set(rootHashes)];
  let isComplete = true;
  // Each batch holds this many decoded indexes at once; disk I/O gains little past this.
  const CONCURRENCY = 16;
  const processed = new Set<string>();

  // Pre-seed liveSet and processed with roots
  for (const root of queue) {
    const clean = sanitizeHash(root);
    liveSet.add(clean);
    processed.add(clean);
  }

  while (queue.length > 0) {
    const batch = queue.splice(0, CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (hash) => {
        const cleanHash = sanitizeHash(hash);
        try {
          const index = await loadBucketIndex(cleanHash, storageRoot);
          return { children: index.entries };
        } catch (err) {
          const path = getPoolPath(cleanHash, storageRoot);
          if (!existsSync(path)) return false;
          return true;
        }
      })
    );

    for (const res of results) {
      if (res === false) {
        isComplete = false;
      } else if (typeof res === "object" && res.children) {
        for (const child of res.children) {
          const cleanChild = sanitizeHash(child.hash);
          if (processed.has(cleanChild)) continue;
          processed.add(cleanChild);
          liveSet.add(cleanChild);

          if (child.type === "directory") {
            queue.push(child.hash);
          } else if (!existsSync(getPoolPath(cleanChild, storageRoot))) {
            // File blobs are leaves: never load them (loadBucketIndex reads the
            // whole blob into memory), only check they are present.
            isComplete = false;
          }
        }
      }
    }

    if (onProgress) {
      onProgress(liveSet.size);
    }
  }

  return isComplete;
}

/**
 * Deep walk to collect all hashes and names from a Merkle branch.
 * Supports optional progress reporting for CLI animations.
 */
export async function collectOrphanCandidates(
  currentHash: string,
  storageRoot: string,
  virtualPath: string = "Root",
  options: {
    baseIndent?: string;
    internalIndent?: string;
    isLastBranch?: boolean;
    onProgress?: (event: UnpublishProgressEvent) => void;
  } = {}
): Promise<OrphanCandidate[]> {
  const { baseIndent = "", internalIndent = "", isLastBranch = true, onProgress } = options;
  const candidates: OrphanCandidate[] = [];

  if (onProgress) {
    onProgress({ type: "directory", name: virtualPath.split('/').pop() || virtualPath, status: "removed", indent: baseIndent + internalIndent, isLast: isLastBranch });
  }

  const nextInternalIndent = internalIndent + (isLastBranch ? "    " : "│   ");
  const cleanHash = sanitizeHash(currentHash);
  const indexPath = getPoolPath(cleanHash, storageRoot);
  const indexFile = Bun.file(indexPath);
  if (!(await indexFile.exists())) return [];

  const stat = await indexFile.stat();
  const index = await loadBucketIndex(cleanHash, storageRoot);

  // Add direct children
  for (let i = 0; i < index.entries.length; i++) {
    const entry = index.entries[i]!;
    const isLast = i === index.entries.length - 1;
    const childPath = joinProtocolPaths(virtualPath, entry.name);

    if (entry.type === "directory") {
      const children = await collectOrphanCandidates(entry.hash, storageRoot, childPath, {
        baseIndent,
        internalIndent: nextInternalIndent,
        isLastBranch: isLast,
        onProgress
      });
      // No spread: a huge subtree would exceed the engine's argument limit.
      for (const child of children) candidates.push(child);
    } else {
      if (onProgress) {
        onProgress({ type: "file", name: entry.name, status: "removed", indent: baseIndent + nextInternalIndent, isLast });
      }
      candidates.push({ hash: entry.hash, name: childPath, size: entry.size });
    }
  }

  // Add the index node itself
  candidates.push({ hash: currentHash, name: virtualPath, size: stat.size });

  return candidates;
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
  async collectLiveHashes(onProgress?: (count: number) => void): Promise<number> {
    const manifestPaths = await this.getManifestPaths();
    const rootHashes: string[] = [];

    // 1. Gather all roots
    for (const path of manifestPaths) {
      const manifest = await loadManifest(path, "");
      if (!manifest) continue;
      for (const bucket of manifest.content.buckets) {
        rootHashes.push(bucket.index_hash);
      }
    }

    // 2. Global Traversal
    const branchComplete = await markHashesFromRoots(
      rootHashes,
      this.storageRoot,
      this.liveSet,
      onProgress
    );
    if (!branchComplete) {
      this._isComplete = false;
    }

    return this.liveSet.size;
  }

  /**
   * Proactively registers hashes that have been detached (unpublished/unmirrored).
   * These are added to the 'candidates' list in orphans.json.
   */
  async registerCandidates(candidates: OrphanCandidate[]): Promise<void> {
    const ledgerPath = join(this.storageRoot, ORPHANS_FILENAME);
    let data: any = {
      generated: new Date().toISOString(),
      live_hashes: 0,
      count: 0,
      size: 0,
      complete_run: false,
      orphans: [],
      candidates: []
    };

    if (existsSync(ledgerPath)) {
      try {
        data = await Bun.file(ledgerPath).json();
        // Update timestamp even if ledger exists to maintain temporal parity
        data.generated = new Date().toISOString();
      } catch (e) {}
    }

    if (!data.candidates) data.candidates = [];

    const known = new Set<string>(data.candidates.map((c: OrphanCandidate) => c.hash));
    for (const cand of candidates) {
      // Avoid duplicates
      if (!known.has(cand.hash)) {
        known.add(cand.hash);
        data.candidates.push(cand);
      }
    }

    await Bun.write(ledgerPath, JSON.stringify(data, null, 2));
  }

  async reconcile(
    options: {
      prune?: boolean,
      dryRun?: boolean,
      trust?: boolean
    } = {}):
    Promise<GCResult> {

    if (options.trust) {
      return this.reconcileTrusted(options);
    }

    // HIGH-SPEED PATH: If pruning or simulating, and a ledger exists, use it.
    if (options.prune || options.dryRun) {
      const ledgerPath = join(this.storageRoot, ORPHANS_FILENAME);
      if (existsSync(ledgerPath)) {
        return this.reconcileFromLedger(ledgerPath, {
          prune: options.prune || false,
          dryRun: options.dryRun || false
        });
      }
    }

    // STANDARD PATH: Full crawl (Audit mode or missing ledger)
    return this.reconcileFullCrawl(options);
  }

  /**
   * Trusted Reconciliation: Reconciles based on the orphan ledger.
   * If options.trust is true, it performs ZERO lookups (assumes all ledger entries are orphans).
   * Otherwise, it performs a high-speed verification of candidates against the LiveSet.
   */
  private async reconcileTrusted(options: { prune?: boolean; dryRun?: boolean; trust?: boolean }): Promise<GCResult> {
    const ledgerPath = join(this.storageRoot, ORPHANS_FILENAME);
    if (!existsSync(ledgerPath)) {
      throw new Error("No GC ledger found. Run a full 'neus gc' audit first to initialize the state.");
    }

    const data = await Bun.file(ledgerPath).json();
    const candidates: OrphanCandidate[] = data.candidates || [];

    const result: GCResult = {
      liveHashes: this.liveSet.size,
      orphansFound: 0,
      bytesReclaimable: 0,
      filesDeleted: 0,
      orphans: []
    };

    const verifiedOrphans: OrphanCandidate[] = [];

    // 1. Gather existing orphans from ledger
    const savedOrphans: OrphanCandidate[] = (data.orphans || []).map((o: any) =>
      typeof o === "string" ? { hash: o, size: 0 } : o
    );

    // 2. Process Candidates & Orphans
    const combinedPotential = [...savedOrphans, ...candidates];

    for (const cand of combinedPotential) {
      const cleanHash = sanitizeHash(cand.hash);

      // If NOT in full trust mode, re-verify against LiveSet
      if (!options.trust) {
        if (!this.liveSet.size) {
            await this.collectLiveHashes();
        }
        if (this.liveSet.has(cleanHash)) continue;
      }

      result.orphansFound++;
      result.bytesReclaimable += cand.size;
      result.orphans!.push({
        hash: cand.hash,
        size: cand.size,
        name: cand.name
      });
      verifiedOrphans.push(cand);
    }

    if (options.prune) {
      for (const orphan of verifiedOrphans) {
        const fullPath = getPoolPath(orphan.hash, this.storageRoot);
        if (existsSync(fullPath)) {
          await unlink(fullPath);
          result.filesDeleted++;

          // Shard Hygiene
          let current = join(fullPath, "..");
          for (let i = 0; i < 3; i++) {
            try { await rmdir(current); current = join(current, ".."); } catch (e) { break; }
          }
        }
      }

      // Update the ledger: remove the pruned entries correctly using hash-based matching
      if (options.prune) {
        const verifiedHashes = new Set(verifiedOrphans.map(v => sanitizeHash(v.hash)));

        // Filter out everything that was just verified (and likely pruned)
        data.candidates = (data.candidates || []).filter((c: OrphanCandidate) => !verifiedHashes.has(sanitizeHash(c.hash)));
        data.orphans = (data.orphans || []).filter((o: any) => {
            const h = sanitizeHash(typeof o === "string" ? o : o.hash);
            return !verifiedHashes.has(h);
        });

        // If the ledger is now empty, delete it
        if (data.candidates.length === 0 && (!data.orphans || data.orphans.length === 0)) {
           try { await unlink(ledgerPath); } catch (e) {}
        } else {
          data.generated = new Date().toISOString();
          await Bun.write(ledgerPath, JSON.stringify(data, null, 2));
        }
      }
    }

    return result;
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
    options: { prune: boolean; dryRun: boolean }
  ): Promise<GCResult> {
    const file = Bun.file(ledgerPath);
    const data = await file.json();
    const ledgerGenerated = new Date(data.generated).getTime();

    // 1. STATE PARITY SAFETY
    const manifestPaths = await this.getManifestPaths();
    let isStale = false;
    for (const path of manifestPaths) {
      const stats = await Bun.file(path).stat();
      if (stats.mtime.getTime() > ledgerGenerated) {
        if (options.prune) {
          throw new Error(
            `Stale Ledger Detected: Manifest at ${path} has been updated since the last audit. ` +
            `Please run a fresh 'neus gc' to reconcile the state before pruning.`
          );
        }
        isStale = true;
      }
    }

    if (isStale) {
      console.warn(`\n⚠️  Note: State has changed since last audit. Dry-run result may be slightly pessimistic.`);
    }

    // 2. Load LiveSet if missing
    if (this.liveSet.size === 0) {
      await this.collectLiveHashes();
    }

    // 3. Merge orphans and candidates for re-verification
    const candidates: OrphanCandidate[] = data.candidates || [];
    const savedOrphans: OrphanCandidate[] = (data.orphans || []).map((o: any) =>
      typeof o === "string" ? { hash: o, size: 0 } : o
    );

    const combinedPotentialOrphans = [...savedOrphans, ...candidates];
    const verifiedOrphans: OrphanCandidate[] = [];

    const result: GCResult = {
      liveHashes: this.liveSet.size,
      orphansFound: 0,
      bytesReclaimable: 0,
      filesDeleted: 0,
      orphans: []
    };

    // 4. Verification against current LiveSet
    for (const orphan of combinedPotentialOrphans) {
      const cleanHash = sanitizeHash(orphan.hash);
      if (!this.liveSet.has(cleanHash)) {
        result.orphansFound++;
        result.bytesReclaimable += orphan.size;
        result.orphans!.push({
          hash: orphan.hash,
          size: orphan.size,
          name: orphan.name
        });
        verifiedOrphans.push(orphan);
      }
    }

    if (options.prune) {
      // Physical sweep
      for (const orphan of verifiedOrphans) {
        const fullPath = getPoolPath(orphan.hash, this.storageRoot);
        if (existsSync(fullPath)) {
          await unlink(fullPath);
          result.filesDeleted++;

          let current = join(fullPath, "..");
          for (let i = 0; i < 3; i++) {
            try { await rmdir(current); current = join(current, ".."); } catch (e) { break; }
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
      filesDeleted: 0,
      orphans: []
    };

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
            const identifiedName = await this.identifyOrphan(entry.name, fstat.size);

            result.orphansFound++;
            result.bytesReclaimable += fstat.size;
            result.orphans?.push({
              hash: entry.name,
              size: fstat.size,
              name: identifiedName
            });

            if (options.prune) {
              await unlink(fullPath);
              result.filesDeleted++;
            }
          }
        }
      }
    };

    await walk(poolRoot, 0);

    if (result.orphansFound > 0 && !options.prune && !options.dryRun) {
      const ledgerPath = join(this.storageRoot, ORPHANS_FILENAME);
      await Bun.write(ledgerPath, JSON.stringify({
        generated: new Date().toISOString(),
        live_hashes: result.liveHashes,
        count: result.orphansFound,
        size: result.bytesReclaimable,
        complete_run: this._isComplete,
        orphans: result.orphans,
      }, null, 2));
    }

    return result;
  }

  /**
   * Attempts to identify the protocol nature of an orphan blob.
   * If it's a small JSON file, it might be a DirectoryIndex.
   */
  private async identifyOrphan(hash: string, size: number): Promise<string | undefined> {
    if (size > 1024 * 100) return undefined; // Too large for a protocol index

    try {
      const index = await loadBucketIndex(hash, this.storageRoot);
      if (index.bucket_id && index.path !== undefined && Array.isArray(index.entries)) {
        const b = index.bucket_id;
        const p = index.path;
        // Avoid redundant prefixing: If path already includes bucket_id, use path directly
        if (p === b || p.startsWith(b + "/")) return p;
        return joinProtocolPaths(b, p);
      }
    } catch (e) {
      // Not a valid protocol index node (could be a file blob)
    }
    return undefined;
  }

  /**
   * Discovers all manifests (local and mirrored) in the storage root.
   *
   * @returns {string[]} Array of manifest paths
   */
  public async getManifestPaths(): Promise<string[]> {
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