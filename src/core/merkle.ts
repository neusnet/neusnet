import { existsSync } from "fs";
import type { BucketIndex, DirectoryEntry } from "../types";
import { getPoolPath, storeJsonAsBlob } from "./storage";

/**
 * THEORY OF OPERATION: Recursive Merkle-DAG Induction
 * --------------------------------------------------
 * This function implements the core "Merge" logic of the Neusnet protocol.
 * Because all directory metadata (BucketIndex) is content-addressed, any change
 * to a file or subdirectory invalidates the hash of its parent.
 *
 * The update process follows a "Drill then Bubble" pattern:
 * 1. DRILL: Recurse down the 'subPath' until the target leaf segment is reached.
 * 2. INDUCT: Insert or update the 'newNodeHash' at that leaf level.
 * 3. BUBBLE: As the recursion unwinds, each parent level recalculates its
 *    own 'entries' list, re-sorts them for determinism, and generates a new
 *    content hash (index_hash).
 *
 * This ensures that a single small file change correctly ripples up to produce
 * a new, valid Root Hash for the entire bucket.
 *
 * @param rootHash The current root hash of the bucket/node
 * @param subPath The relative path within the DAG where the new node should be placed
 * @param newNodeHash The hash of the new content/directory to inject
 * @param storageRoot The storage root
 * @returns The new root hash, size, and file count of the updated DAG
 */
export async function updateMerkleDag(
  rootHash: string,
  subPath: string,
  newNodeHash: string,
  storageRoot: string,
  metadata: Partial<DirectoryEntry> = {}
): Promise<{ hash: string; size: number; count: number }> {
  const cleanRootHash = rootHash.replace("sha256:", "");
  const poolPath = getPoolPath(cleanRootHash, storageRoot);

  if (!existsSync(poolPath)) {
    throw new Error(`Missing Merkle Node: ${cleanRootHash}`);
  }

  const index: BucketIndex = await (Bun.file(poolPath).json());
  const pathParts = subPath.split("/").filter(Boolean);

  if (pathParts.length === 0) {
    // Replacing the root itself (though usually handled by outer logic)
    return { hash: newNodeHash, size: metadata.size || 0, count: metadata.count || 0 };
  }

  const currentPart = pathParts[0];
  if (!currentPart) {
    throw new Error(`Invalid subPath: ${subPath}`);
  }
  const remainingPath = pathParts.slice(1).join("/");

  // Find the entry that matches the current path segment
  let entryIndex = index.entries.findIndex(e => e.name === currentPart);
  let targetEntry: DirectoryEntry;

  if (remainingPath === "") {
    // BASE CASE: the actual leaf folder to replace/add
    targetEntry = {
      name: currentPart,
      type: "directory",
      hash: newNodeHash,
      size: metadata.size || 0,
      count: metadata.count || 0,
      modified: new Date().toISOString(),
      mime_type: metadata.mime_type
    };
  } else {
    // RECURSION: need to go deeper
    let parentEntry = index.entries[entryIndex];

    if (!parentEntry) {
      // AUTO-CREATE MISSING DIRECTORY NODE
      const { createBucketIndex } = await import("./manifest");
      const { joinProtocolPaths } = await import("./utils/paths");

      const childPath = joinProtocolPaths(index.path, currentPart);
      const childSeed = createBucketIndex({ id: index.bucket_id, path: childPath, entries: [] });
      const childHash = await storeJsonAsBlob(childSeed, storageRoot);

      parentEntry = {
        name: currentPart,
        type: "directory",
        hash: childHash,
        size: 0,
        count: 0,
        modified: new Date().toISOString()
      };
    } else if (parentEntry.type !== "directory") {
      throw new Error(`Path collision: ${currentPart} exists but is not a directory in DAG.`);
    }

    const childResult = await updateMerkleDag(
      parentEntry.hash,
      remainingPath,
      newNodeHash,
      storageRoot,
      metadata
    );

    targetEntry = {
      name: parentEntry.name,
      type: parentEntry.type,
      hash: childResult.hash,
      size: childResult.size,
      count: childResult.count,
      modified: new Date().toISOString(),
      mime_type: parentEntry.mime_type
    };
  }

  // Update indices and recalculate totals
  if (entryIndex === -1) {
    index.entries.push(targetEntry);
  } else {
    index.entries[entryIndex] = targetEntry;
  }

  // Finalize the current level
  index.entries.sort((a, b) => a.name < b.name ? -1 : 1);

  // Re-calculate totals for this node based on children
  let newTotalSize = 0;
  let newTotalCount = 0;
  for (const e of index.entries) {
    newTotalSize += e.size;
    newTotalCount += e.count;
  }

  const newHash = await storeJsonAsBlob(index, storageRoot);
  return { hash: newHash, size: newTotalSize, count: newTotalCount };
}
