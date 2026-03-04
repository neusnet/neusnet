import { existsSync } from "fs";
import { mkdir, rm } from "fs/promises";
import { dirname, join, relative } from "path";
import type { BucketIndex, Manifest } from "../types";
import { Logger } from "./logger";
import { getPoolPath } from "./storage";
import { loadSubscriptions } from "./subscription";

const log = new Logger("vfs");

/**
 * Build the virtual filesystem bridge (symlinks)
 *
 * @param manifest The manifest to build the virtual filesystem bridge for.
 * @param storageRoot The root directory of the local storage.
 * @param type The type of the virtual filesystem bridge to build.
 * @returns A promise that resolves when the virtual filesystem bridge is built.
 */
export async function buildVfsBridge(
  manifest: Manifest,
  storageRoot: string,
  type: 'pool' | 'mirror' = 'pool'
) {
  // ALIGNMENT:
  // Mirrored -> ~/neus/mirror/alice.com/virtual/
  // Local    -> ~/neus/virtual/
  const domainDir = type === 'mirror'
    ? join(storageRoot, "mirror", manifest.domain, "virtual")
    : join(storageRoot, "virtual");

  // 1. Wipe and rebuild for consistency
  if (existsSync(domainDir)) {
    await rm(domainDir, { recursive: true, force: true });
  }
  await mkdir(domainDir, { recursive: true });

  // 2. Load Subscription Ledger (to respect mirroring intent)
  const ledger = await loadSubscriptions(storageRoot);
  const domainSubscription = ledger.subscriptions[manifest.domain];

  // 3. Process each bucket
  for (const bucket of manifest.content.buckets) {
    // SECURITY: Only build the VFS for buckets where:
    // 1. Root index exists in the pool.
    // 2. If it is a mirror, the intent exists to sync this bucket.
    const cleanRootHash = sanitizeHash(bucket.index_hash);
    const isPresent = existsSync(getPoolPath(cleanRootHash, storageRoot));
    const isSubscribed = type === 'pool' || (domainSubscription && domainSubscription.buckets[bucket.id] !== undefined);

    if (!isPresent || !isSubscribed) {
      continue;
    }

    // Logic: Mounting is performed based on the virtual PATH defined in the manifest,
    // not the internal Bucket ID. This ensures consistency with the Gateway.
    const bucketSub = domainSubscription?.buckets[bucket.id];
    const targetPath = bucketSub?.target_path || "";

    const relativeMount = bucket.path.replace(/^\/+/, "");
    let bucketDir = join(domainDir, relativeMount);
    let mountHash = bucket.index_hash;

    // ELITE ISOLATION: Sub-folders are mounted directly at their location for partial syncs
    // to avoid creating sibling folders in the VFS.
    if (targetPath) {
      bucketDir = join(bucketDir, targetPath);
      // Resolve hash for this subpath to enable direct mounting.
      // However, the VFS builder traditionally starts from bucket root.
      // Use helper to resolve hash for mirrored content.
      const ledger = await loadSubscriptions(storageRoot);
      const sub = ledger.subscriptions[manifest.domain]?.buckets[bucket.id];
      // Note: Relies on re-indexing logic for pathing.
      // VFS builds from the specified branch if targetPath is set.
      // The hash is resolved locally to avoid re-fetching.
      // Actually, resolvePathToHash can be used here since it's local (disk-based).
      const { resolvePathToHash } = await import("./mirror");
      try {
        mountHash = await resolvePathToHash(bucket.index_hash, targetPath, "", storageRoot);
      } catch (e) {
        log.warn(`⚠️ Could not resolve VFS mount hash for ${targetPath}. Falling back to root.`);
      }
    }

    await mkdir(bucketDir, { recursive: true });
    await buildVfsNode(mountHash, bucketDir, storageRoot);
  }
}

/**
 * Removes the virtual filesystem bridge for a mirrored domain.
 *
 * @param domain The domain to remove the bridge for.
 * @param storageRoot The root directory of the local storage.
 */
export async function removeVfsBridge(domain: string, storageRoot: string) {
  const domainDir = join(storageRoot, "mirror", domain, "virtual");
  if (existsSync(domainDir)) {
    log.info(`🗑️  Removing VFS bridge for ${domain}`);
    await rm(domainDir, { recursive: true, force: true });
  }
}

/**
 * Helper to sanitize hashes for the pool, supporting both prefixed and raw hex.
 *
 * @param hash The hash to sanitize.
 * @returns The sanitized hash.
 */
function sanitizeHash(hash: string): string {
  return hash.startsWith("sha256:") ? hash.substring(7) : hash;
}

/**
 * Iteratively builds the symlink tree from Shard Indices.
 * Optimized for O(1) memory during 15GB+ repository bridging.
 *
 * @param startHash The starting hash.
 * @param startDir The starting directory.
 * @param storageRoot The root directory of the local storage.
 * @returns A promise that resolves when the virtual filesystem bridge is built.
 */
async function buildVfsNode(
  startHash: string,
  startDir: string,
  storageRoot: string
): Promise<void> {
  const queue: { hash: string; currentDir: string }[] = [{
    hash: startHash,
    currentDir: startDir
  }];

  while (queue.length > 0) {
    const { hash, currentDir } = queue.shift()!;
    const cleanHash = sanitizeHash(hash);
    const indexPath = getPoolPath(cleanHash, storageRoot);
    const indexFile = Bun.file(indexPath);

    if (!(await indexFile.exists())) {
      log.warn(`⚠️  Missing index shard in pool: ${cleanHash.substring(0, 8)}`);
      continue;
    }

    // 1. Process this directory's index
    const index: BucketIndex = await indexFile.json();
    let entryCount = 0;

    for (const entry of index.entries) {
      entryCount++;
      // Yield to event loop every 100 entries to prevent handle exhaustion/OOM
      if (entryCount % 100 === 0) {
        // Puts task at the end of the event loop queue, allowing other tasks to run
        // This is important for long running tasks that would otherwise block the event loop
        await new Promise(resolve => setTimeout(resolve, 0));
        // Force garbage collection
        Bun.gc(false);
      }

      const entryPath = join(currentDir, entry.name);

      if (entry.type === "directory") {
        const cleanHash = sanitizeHash(entry.hash);
        const indexPath = getPoolPath(cleanHash, storageRoot);
        if (existsSync(indexPath)) {
          await mkdir(entryPath, { recursive: true });
          queue.push({ hash: entry.hash, currentDir: entryPath });
        }
      } else {
        const fileHash = sanitizeHash(entry.hash);
        const blobPath = getPoolPath(fileHash, storageRoot);

        if (!existsSync(blobPath)) {
          log.warn(`⚠️  Missing blob in pool: ${fileHash.substring(0, 8)} for ${entry.name}`);
          continue;
        }

        await mkdir(dirname(entryPath), { recursive: true });

        if (process.platform === "win32") {
          const { win32 } = await import("path");
          const targetPath = win32.resolve(blobPath);
          const finalEntryPath = win32.resolve(entryPath);
          const { link, symlink: winSymlink } = await import("fs/promises");
          try {
            await link(targetPath, finalEntryPath);
          } catch (err: any) {
            try {
              await winSymlink(targetPath, finalEntryPath, "file");
            } catch (symErr: any) { }
          }
        } else {
          const { symlink: nixSymlink, unlink } = await import("fs/promises");
          if (existsSync(entryPath)) {
            await unlink(entryPath).catch(() => { });
          }
          const relPath = relative(dirname(entryPath), blobPath);
          await nixSymlink(relPath, entryPath);
        }
      }
    }
  }
}
