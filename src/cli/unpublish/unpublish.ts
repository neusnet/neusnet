import { join } from "path";
import { canonicalStringify, loadManifest } from "../../core/manifest";
import { parseProtocolUri } from "../../core/resolve";
import { getPoolPath, storeJsonAsBlob } from "../../core/storage";
import { normalizePath, stripBucketPrefix } from "../../core/utils/paths";
import type { BucketIndex, DirectoryEntry } from "../../types";

/**
 * Unpublish a resource from the Neusnet node.
 * Supports files and entire directory trees.
 *
 * @param uri - The URI of the resource to unpublish (e.g., neus://my.domain/photos/cat.jpg).
 * @param storageRoot - The root directory of the Neusnet storage.
 * @returns True if the resource was unpublished, false otherwise.
 */
export async function unpublishAction(
  uri: string,
  storageRoot: string
): Promise<boolean> {
  // 1. Parse URI
  const { domain, virtualPath } = parseProtocolUri(uri);
  const normalizedPath = normalizePath(virtualPath);

  console.log(`🗑️  Unpublishing ${uri}...`);

  // 2. Load Manifest
  const manifestPath = join(storageRoot, "neusnet.manifest.json");
  const manifest = await loadManifest(manifestPath, domain);
  if (!manifest) throw new Error("Manifest not found");

  // 3. Find specific bucket (Longest Prefix Match)
  const sortedBuckets = [...manifest.content.buckets].sort((a,b) => b.path.length - a.path.length);
  const bucketIndexInManifest = sortedBuckets.findIndex(b => {
    const bPath = normalizePath(b.path);
    return bPath === "" || normalizedPath.startsWith(bPath);
  });

  if (bucketIndexInManifest === -1) {
    console.error(`❌ Path not found in any bucket: ${virtualPath}`);
    return false;
  }

  const bucket = sortedBuckets[bucketIndexInManifest]!;

  // 4. Prepare path parts for recursion
  const pathParts = stripBucketPrefix(normalizedPath, bucket.path)
    .split("/")
    .filter(p => p !== "");

  if (pathParts.length === 0) {
    // Edge Case: Unpublishing the bucket root itself.
    // This removes the bucket from the manifest entirely.
    console.log(`📦 Removing entire bucket [${bucket.id}] at ${bucket.path}`);
    manifest.content.buckets = manifest.content.buckets.filter(b => b !== bucket);
  } else {
    // Recursive Pruning
    const result = await prunePathFromIndex(bucket.index_hash, pathParts, storageRoot, bucket.id, bucket.path);

    if (!result.modified) {
      console.warn(`⚠️  Resource not found: ${virtualPath}`);
      return false;
    }

    if (result.hash === null) {
      // Index became empty, remove bucket
      console.log(`📦 Bucket [${bucket.id}] became empty, removing from manifest.`);
      manifest.content.buckets = manifest.content.buckets.filter(b => b !== bucket);
    } else {
      // Update bucket pointer
      bucket.index_hash = result.hash;
      bucket.total_size = result.size;
      bucket.file_count = result.count;
    }
  }

  // 5. Commit Manifest
  manifest.content.metadata.updated = new Date().toISOString();
  manifest.content.metadata.timestamp = Math.floor(Date.now() / 1000);

  // Note: Standard practice is to re-sign here, but our current manifest system
  // expects the caller to handle signing if needed. For now, we write the updated JSON.
  await Bun.write(manifestPath, canonicalStringify(manifest));

  console.log(`✨ Successfully removed ${virtualPath} from manifest.`);
  return true;
}

/**
 * Recursively traverses the Merkle-DAG to remove a target entry.
 */
async function prunePathFromIndex(
  currentHash: string,
  pathParts: string[],
  storageRoot: string,
  bucketId: string,
  virtualPath: string
): Promise<{ hash: string | null; size: number; count: number; modified: boolean }> {
  const [_, expectedHash] = currentHash.split(":");
  const indexPath = getPoolPath(expectedHash!, storageRoot);
  const indexFile = Bun.file(indexPath);
  if (!(await indexFile.exists())) {
    throw new Error(`Corrupt DAG: Index ${currentHash} missing from pool.`);
  }

  const index: BucketIndex = await indexFile.json();
  const part = pathParts[0];

  if (!part) {
     const { size, count } = sumEntries(index.entries);
     return { hash: currentHash, size, count, modified: false };
  }

  const isTarget = pathParts.length === 1;

  const entryIndex = index.entries.findIndex(e => e.name === part);
  if (entryIndex === -1) {
    const { size, count } = sumEntries(index.entries);
    return { hash: currentHash, size, count, modified: false };
  }

  const entry = index.entries[entryIndex]!;

  if (isTarget) {
    // TARGET FOUND: Remove it
    index.entries.splice(entryIndex, 1);
  } else {
    // RECURSE DEEPER
    if (entry.type !== "directory") {
       // Target path points deeper, but we hit a file
       const { size, count } = sumEntries(index.entries);
       return { hash: currentHash, size, count, modified: false };
    }

    const nextPath = join(virtualPath, part);
    const result = await prunePathFromIndex(entry.hash, pathParts.slice(1), storageRoot, bucketId, nextPath);

    if (!result.modified) {
      const { size, count } = sumEntries(index.entries);
      return { hash: currentHash, size, count, modified: false };
    }

    if (result.hash === null) {
      // Sub-directory became empty, drop its entry
      index.entries.splice(entryIndex, 1);
    } else {
      // Update entry with new Merkle state
      index.entries[entryIndex] = {
        ...entry,
        hash: result.hash,
        size: result.size,
        count: result.count,
        modified: new Date().toISOString()
      };
    }
  }

  // Final check: Did this index become empty?
  if (index.entries.length === 0) {
    return { hash: null, size: 0, count: 0, modified: true };
  }

  // Re-save updated Index BLOB
  const newHash = await storeJsonAsBlob(index, storageRoot);
  const { size, count } = sumEntries(index.entries);
  return { hash: newHash, size, count, modified: true };
}

/**
 * Utility to calculate recursive totals for an index level.
 */
function sumEntries(entries: DirectoryEntry[]): { size: number; count: number } {
  return entries.reduce(
    (acc, e) => ({
      size: acc.size + e.size,
      count: acc.count + e.count
    }),
    { size: 0, count: 0 }
  );
}