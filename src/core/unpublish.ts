import type { BucketIndex, DirectoryEntry, OrphanCandidate, UnpublishProgressEvent } from "../types";
import { collectOrphanCandidates } from "./gc";
import { getPoolPath, loadBucketIndex, commitBucketIndex } from "./storage";
import { joinProtocolPaths } from "./utils/paths";

/**
 * Recursively traverses the Merkle-DAG to remove a target entry.
 *
 * @param currentHash - The hash of the current directory index node.
 * @param pathParts - The remaining path segments to navigate.
 * @param storageRoot - The root of the storage pool.
 * @param bucketId - The ID of the bucket.
 * @param virtualPath - The current virtual path during traversal.
 * @param options - Optional progress callback and indentation.
 */
export async function unpublishPath(
  currentHash: string,
  pathParts: string[],
  storageRoot: string,
  bucketId: string,
  virtualPath: string,
  options: {
    indent?: string;
    onProgress?: (event: UnpublishProgressEvent) => void;
  } = {}
): Promise<{
  hash: string | null;
  size: number;
  count: number;
  modified: boolean;
  candidates: OrphanCandidate[];
}> {
  const { indent = "", onProgress } = options;
  const candidates: OrphanCandidate[] = [];

  const [_, expectedHash] = currentHash.split(":");
  const indexPath = getPoolPath(expectedHash!, storageRoot);
  const indexFile = Bun.file(indexPath);
  if (!(await indexFile.exists())) {
    throw new Error(`Corrupt DAG: Index ${currentHash} missing from pool.`);
  }

  const index = await loadBucketIndex(currentHash, storageRoot);
  const part = pathParts[0];

  if (!part) {
    const { size, count } = sumEntries(index.entries);
    return { hash: currentHash, size, count, modified: false, candidates: [] };
  }

  const isTarget = pathParts.length === 1;
  const entryIndex = index.entries.findIndex(e => e.name === part);

  if (entryIndex === -1) {
    const { size, count } = sumEntries(index.entries);
    return { hash: currentHash, size, count, modified: false, candidates: [] };
  }

  const entry = index.entries[entryIndex]!;
  const childPath = joinProtocolPaths(virtualPath, entry.name);

  if (isTarget) {
    // TARGET FOUND: Walk it for logging and candidate collection
    if (entry.type === "directory") {
      const children = await collectOrphanCandidates(entry.hash, storageRoot, childPath, {
        baseIndent: indent,
        onProgress
      });
      for (const child of children) candidates.push(child);
    } else {
      onProgress?.({ type: entry.type, name: entry.name, status: "removed", indent, isLast: true });
      candidates.push({ hash: entry.hash, name: childPath, size: entry.size });
    }

    index.entries.splice(entryIndex, 1);
  } else {
    // RECURSE DEEPER
    if (entry.type !== "directory") {
      const { size, count } = sumEntries(index.entries);
      return { hash: currentHash, size, count, modified: false, candidates: [] };
    }

    const nextPath = joinProtocolPaths(virtualPath, part);
    const result = await unpublishPath(entry.hash, pathParts.slice(1), storageRoot, bucketId, nextPath, {
      indent,
      onProgress
    });

    if (!result.modified) {
      const { size, count } = sumEntries(index.entries);
      return { hash: currentHash, size, count, modified: false, candidates: [] };
    }

    candidates.push(...result.candidates);

    if (result.hash === null) {
      index.entries.splice(entryIndex, 1);
    } else {
      index.entries[entryIndex] = {
        ...entry,
        hash: result.hash,
        size: result.size,
        count: result.count,
        modified: new Date().toISOString()
      };
    }
  }

  const { size, count } = sumEntries(index.entries);
  const newHash = await commitBucketIndex(index, storageRoot);

  // The old index itself is now an orphan candidate
  candidates.push({ hash: currentHash, name: virtualPath, size: (await indexFile.stat()).size });

  return { hash: newHash, size, count, modified: true, candidates };
}

/**
 * Utility to calculate recursive totals for an index level.
 */
export function sumEntries(entries: DirectoryEntry[]): { size: number; count: number } {
  return entries.reduce(
    (acc, e) => ({
      size: acc.size + e.size,
      count: acc.count + e.count
    }),
    { size: 0, count: 0 }
  );
}
