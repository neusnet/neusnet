import { readdir } from "fs/promises";
import { join } from "path";
import type { DirectoryEntry } from "../types";
import { createBucketIndex } from "./manifest";
import { storeContent, storeJsonAsBlob } from "./storage";
import { joinProtocolPaths } from "./utils/paths";

/**
 * Recurisvely ingests a directory, storing indices in the pool
 * and returning the hash of the current level's BucketIndex.
 *
 * @param folderPath - The path to the folder to ingest.
 * @param bucketId - The ID of the bucket to ingest the folder into.
 * @param storageRoot - The root directory of the storage pool.
 * @param ignoreList - A set of file paths to ignore.
 * @returns An object containing the hash and size of the current level's BucketIndex.
 */
export async function ingestFolder(
  folderPath: string,
  bucketId: string,
  storageRoot: string,
  virtualPath: string,
  ignoreList: Set<string>
): Promise<{hash: string; size: number; count: number}> {
  const entries = await readdir(folderPath, { withFileTypes: true });
  const directoryEntries: DirectoryEntry[] = [];
  let totalSize = 0;
  let totalCount = 0;

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    if (ignoreList.has(entry.name.toLocaleLowerCase())) continue;

    const fullPath = join(folderPath, entry.name);
    const stats = await Bun.file(fullPath).stat();

    if (entry.isDirectory()) {
      // PROCESS DIRECTORY: RECURSE: process child node first
      const nextVirtual = joinProtocolPaths(virtualPath, entry.name);
      const child = await ingestFolder(fullPath, bucketId, storageRoot, nextVirtual, ignoreList);

      directoryEntries.push({
        name: entry.name,
        type: "directory",
        hash: child.hash,
        size: child.size,
        count: child.count,
        modified: stats.mtime.toISOString(),
      });
      totalSize += child.size;
      totalCount += child.count;
    } else {
      // PROCESS FILE: Hash the content and store in pool
      const file = Bun.file(fullPath);
      const meta = await storeContent(fullPath, storageRoot, entry.name);

      directoryEntries.push({
        name: entry.name,
        type: "file",
        hash: meta.hash,
        size: meta.size,
        count: 1,
        mime_type: file.type,
        modified: stats.mtime.toISOString(),
      });
      totalSize += meta.size;
      totalCount += 1;
    }
  }

  // Create and store the index for this directory
  const index = createBucketIndex({
    id: bucketId,
    path: virtualPath, // relative path
    entries: directoryEntries,
  });

  const indexHash = await storeJsonAsBlob(index, storageRoot);
  return { hash: indexHash, size: totalSize, count: totalCount };
}