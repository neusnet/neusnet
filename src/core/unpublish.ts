import type { BucketIndex, DirectoryEntry } from "../types";
import { getPoolPath, storeJsonAsBlob } from "./storage";
import { joinProtocolPaths } from "./utils/paths";

export type UnpublishProgressEvent = {
  type: "directory" | "file";
  name: string;
  status: "removed";
  indent: string;
  isLast: boolean;
};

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
): Promise<{ hash: string | null; size: number; count: number; modified: boolean }> {
  const { indent = "", onProgress } = options;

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
    // TARGET FOUND: Walk it for logging if it's a directory, then remove it
    if (entry.type === "directory" && onProgress) {
      await walkAndNotifyPruning(entry.hash, entry.name, indent, "", true, storageRoot, onProgress);
    } else {
      onProgress?.({ type: entry.type, name: entry.name, status: "removed", indent, isLast: true });
    }
    
    index.entries.splice(entryIndex, 1);
  } else {
    // RECURSE DEEPER
    if (entry.type !== "directory") {
      const { size, count } = sumEntries(index.entries);
      return { hash: currentHash, size, count, modified: false };
    }

    const nextPath = joinProtocolPaths(virtualPath, part);
    const result = await unpublishPath(entry.hash, pathParts.slice(1), storageRoot, bucketId, nextPath, {
      indent, // Keep same base indent for traversal? No, usually we might want to show traversal.
              // But for unpublish, we usually only care about the target's removal branch.
      onProgress
    });

    if (!result.modified) {
      const { size, count } = sumEntries(index.entries);
      return { hash: currentHash, size, count, modified: false };
    }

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

  if (index.entries.length === 0) {
    return { hash: null, size: 0, count: 0, modified: true };
  }

  const newHash = await storeJsonAsBlob(index, storageRoot);
  return { hash: newHash, size, count, modified: true };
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

/**
 * Deep walk to notify what's being detached/removed.
 */
async function walkAndNotifyPruning(
  currentHash: string,
  dirName: string,
  baseIndent: string,
  internalIndent: string,
  isLastBranch: boolean,
  storageRoot: string,
  onProgress: (event: UnpublishProgressEvent) => void
) {
  const fullIndent = baseIndent + internalIndent;
  onProgress({ type: "directory", name: dirName, status: "removed", indent: baseIndent + internalIndent, isLast: isLastBranch });

  const nextInternalIndent = internalIndent + (isLastBranch ? "    " : "│   ");

  const [_, expectedHash] = currentHash.split(":");
  const indexPath = getPoolPath(expectedHash!, storageRoot);
  const indexFile = Bun.file(indexPath);
  if (!(await indexFile.exists())) return;

  const index: BucketIndex = await indexFile.json();
  for (let i = 0; i < index.entries.length; i++) {
    const entry = index.entries[i]!;
    const isLast = i === index.entries.length - 1;

    if (entry.type === "directory") {
      await walkAndNotifyPruning(entry.hash, entry.name, baseIndent, nextInternalIndent, isLast, storageRoot, onProgress);
    } else {
      onProgress({ type: "file", name: entry.name, status: "removed", indent: baseIndent + nextInternalIndent, isLast });
    }
  }
}
