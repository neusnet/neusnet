import { readdir } from "fs/promises";
import { join } from "path";
import type { DirectoryEntry, IngestProgressEvent } from "../types";
import { createBucketIndex } from "./manifest";
import { storeContent, storeJsonAsBlob } from "./storage";
import { joinProtocolPaths } from "./utils/paths";

/**
 * THEORY OF OPERATION: Recursive Ingestion & DAG Assembly
 * -----------------------------------------------------
 * This function performs the initial "Discovery" phase of the Neusnet publishing lifecycle.
 * It transforms a standard OS directory structure into a Content-Addressed Merkle-DAG.
 *
 * The process is Bottom-Up Recursive:
 * 1. Files are hashed and stored in the blob pool immediately.
 * 2. For nested directories, the function recurses to calculate their hashes first.
 * 3. Once all children (files or subfolders) of the current directory are processed,
 *    a `BucketIndex` object is created containing their names and hashes.
 * 4. This `BucketIndex` is itself JSON-serialized, hashed, and stored in the pool.
 *
 * This recursive assembly ensures that the final hash returned by 'ingestFolder'
 * represents the CRYPTOGRAPHIC STATE of the entire folder tree.
 *
 * @param folderPath - The local OS path to the folder to ingest.
 * @param bucketId - The ID of the target bucket.
 * @param storageRoot - The root directory of the Neusnet storage pool.
 * @param virtualPath - The virtual path this folder represents within the protocol.
 * @param ignoreList - A set of filenames to skip (e.g., .DS_Store, .git).
 * @param options - Optional progress callback and indentation.
 * @returns An object containing the final Merkle root hash, total size and file count.
 */
export async function ingestFolder(
  folderPath: string,
  bucketId: string,
  storageRoot: string,
  virtualPath: string,
  ignoreList: Set<string>,
  options: {
    indent?: string;
    onProgress?: (event: IngestProgressEvent) => void;
  } = {}
): Promise<{ hash: string; size: number; count: number }> {
  const { indent = "", onProgress } = options;
  const entries = await readdir(folderPath, { withFileTypes: true });

  // Entries are filtered initially to ensure correct handling of tree "last child" markers.
  const filteredEntries = entries.filter(entry => {
    if (entry.name.startsWith(".")) return false;
    if (ignoreList.has(entry.name.toLocaleLowerCase())) return false;
    return true;
  });

  const directoryEntries: DirectoryEntry[] = [];
  let totalSize = 0;
  let totalCount = 0;

  for (const [i, entry] of filteredEntries.entries()) {
    const isLast = i === filteredEntries.length - 1;
    const fullPath = join(folderPath, entry.name);
    const stats = await Bun.file(fullPath).stat();

    if (entry.isDirectory()) {
      // Notify discovery phase
      onProgress?.({ type: "directory", name: entry.name, status: "discovered", indent, isLast });

      const nextIndent = indent + (isLast ? "    " : "│   ");
      const nextVirtual = joinProtocolPaths(virtualPath, entry.name);

      // PROCESS DIRECTORY: RECURSE
      const child = await ingestFolder(fullPath, bucketId, storageRoot, nextVirtual, ignoreList, {
        indent: nextIndent,
        onProgress
      });

      // RELIEF: Yield and GC hint after every directory finished
      // Puts task at the end of the event loop queue, allowing other tasks to run
      // This is important for long running tasks that would otherwise block the event loop
      await new Promise(resolve => setTimeout(resolve, 0));
      // Force garbage collection
      Bun.gc(false);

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
      // Notify entry discovery
      onProgress?.({ type: "file", name: entry.name, status: "discovered", indent, isLast });

      // PROCESS FILE: Hash the content and store in pool
      const file = Bun.file(fullPath);
      const meta = await storeContent(fullPath, storageRoot, entry.name);

      // Notify storage completion
      onProgress?.({ type: "file", name: entry.name, status: "stored", indent, isLast });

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

    // YIELDING: Every 100 entries, we yield to the event loop.
    // This prevents OOM and event loop starvation on massive folders.
    if (i > 0 && i % 100 === 0) {
      // Puts task at the end of the event loop queue, allowing other tasks to run
      // This is important for long running tasks that would otherwise block the event loop
      await new Promise(resolve => setTimeout(resolve, 0));
      // Force garbage collection
      Bun.gc(false);
    }
  }

  // Create and store the index for this directory
  const index = createBucketIndex({
    id: bucketId,
    path: virtualPath,
    entries: directoryEntries,
  });

  const indexHash = await storeJsonAsBlob(index, storageRoot);
  return { hash: indexHash, size: totalSize, count: totalCount };
}
