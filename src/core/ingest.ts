import { readdir } from "fs/promises";
import { basename, join } from "path";
import type { DirectoryEntry, IngestProgressEvent } from "../types";
import { createBucketIndex } from "./manifest";
import { commitBucketIndex, storeContent } from "./storage";
import { joinProtocolPaths } from "./utils/paths";
import { pressureRelief, yieldEvery } from "./utils/yield";

type IngestOptions = {
  indent?: string;
  onProgress?: (event: IngestProgressEvent) => void;
};

type IngestResult = { hash: string; size: number; count: number };
type EntriesResult = { entries: DirectoryEntry[]; size: number; count: number };

// ---------------------------------------------------------------------------
// Private helpers
// ---------------------------------------------------------------------------

/** Stores a single file and returns its DirectoryEntry wrapped in an EntriesResult. */
async function ingestSingleFile(
  objectPath: string,
  storageRoot: string,
  options: IngestOptions = {}
): Promise<EntriesResult> {
  const { indent = "", onProgress } = options;
  const name = basename(objectPath);

  onProgress?.({ type: "file", name, status: "discovered", indent, isLast: true });

  const stats = await Bun.file(objectPath).stat();
  const meta = await storeContent(objectPath, storageRoot, name, (bytesDone, totalBytes) => {
    onProgress?.({ type: "file", name, status: "processing", indent, isLast: true, bytesDone, totalBytes });
  });

  onProgress?.({ type: "file", name, status: "stored", indent, isLast: true });

  return {
    entries: [{
      name,
      type: "file",
      hash: meta.hash,
      size: meta.size,
      count: 1,
      mime_type: Bun.file(objectPath).type,
      modified: stats.mtime.toISOString(),
    }],
    size: meta.size,
    count: 1,
  };
}

/**
 * Traverses one directory level, recursing into subdirectories via ingestObject.
 * Returns the aggregated DirectoryEntry list together with size/count totals.
 */
async function ingestDirectory(
  objectPath: string,
  bucketId: string,
  storageRoot: string,
  virtualPath: string,
  ignoreList: Set<string>,
  options: IngestOptions = {},
): Promise<EntriesResult> {
  const { indent = "", onProgress } = options;
  const entries: DirectoryEntry[] = [];
  let totalSize = 0;
  let totalCount = 0;

  const rawEntries = await readdir(objectPath, { withFileTypes: true });
  // Filtered upfront to ensure correct handling of tree "last child" markers.
  const filteredEntries = rawEntries.filter(entry => {
    if (entry.name.startsWith(".")) return false;
    if (ignoreList.has(entry.name.toLocaleLowerCase())) return false;
    return true;
  });

  for (const [i, entry] of filteredEntries.entries()) {
    const isLast = i === filteredEntries.length - 1;
    const fullPath = join(objectPath, entry.name);
    const stats = await Bun.file(fullPath).stat();

    if (entry.isDirectory()) {
      onProgress?.({ type: "directory", name: entry.name, status: "discovered", indent, isLast });

      const nextIndent = indent + (isLast ? "    " : "│   ");
      const nextVirtual = joinProtocolPaths(virtualPath, entry.name);

      // RECURSE: each subdirectory becomes its own committed index node
      const child = await ingestObject(
        fullPath,
        "directory",
        bucketId,
        storageRoot,
        nextVirtual,
        ignoreList,
        { indent: nextIndent, onProgress },
      );

      // RELIEF: Yield and GC hint after every directory finished
      await pressureRelief();

      entries.push({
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
      onProgress?.({ type: "file", name: entry.name, status: "discovered", indent, isLast });

      // PROCESS FILE: Hash the content and store in pool
      const file = Bun.file(fullPath);
      const meta = await storeContent(fullPath, storageRoot, entry.name, (bytesDone, totalBytes) => {
        onProgress?.({ type: "file", name: entry.name, status: "processing", indent, isLast, bytesDone, totalBytes });
      });

      onProgress?.({ type: "file", name: entry.name, status: "stored", indent, isLast });

      entries.push({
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

    // YIELDING: Periodically yield via utility
    await yieldEvery(i);
  }

  return { entries, size: totalSize, count: totalCount };
}

// ---------------------------------------------------------------------------
// Public orchestrator
// ---------------------------------------------------------------------------

/**
 * THEORY OF OPERATION: Recursive Ingestion & DAG Assembly
 * -----------------------------------------------------
 * Root orchestrator for the "Discovery" phase of the Neusnet publishing lifecycle.
 * Transforms a local OS path (file or directory) into a Content-Addressed Merkle-DAG node.
 *
 * - Files:       delegates to ingestSingleFile, wraps result in a BucketIndex.
 * - Directories: delegates to ingestDirectory (which recurses back here for subdirs),
 *               then wraps the aggregated entries in a BucketIndex.
 *
 * Either way, the returned hash is the CRYPTOGRAPHIC STATE of all content below this node.
 *
 * @param objectPath  - The local OS path to the file or folder to ingest.
 * @param objectType  - Whether the path is a "file" or "directory".
 * @param bucketId    - The ID of the target bucket.
 * @param storageRoot - The root directory of the Neusnet storage pool.
 * @param virtualPath - The virtual path this node represents within the protocol.
 * @param ignoreList  - A set of filenames to skip (e.g., .DS_Store, .git).
 * @param options     - Optional progress callback and tree-indentation prefix.
 * @returns An object containing the committed index hash, total size and file count.
 */
export async function ingestObject(
  objectPath: string,
  objectType: "file" | "directory",
  bucketId: string,
  storageRoot: string,
  virtualPath: string,
  ignoreList: Set<string>,
  options: IngestOptions = {},
): Promise<IngestResult> {
  const { entries, size, count } = objectType === "file"
    ? await ingestSingleFile(objectPath, storageRoot, options)
    : await ingestDirectory(objectPath, bucketId, storageRoot, virtualPath, ignoreList, options);

  const index = createBucketIndex({ id: bucketId, path: virtualPath, entries });
  const hash = await commitBucketIndex(index, storageRoot);
  return { hash, size, count };
}

/**
 * Offloads the ingestion process to a background worker to prevent event-loop blocking.
 *
 * @param folderPath - The local OS path to the folder to ingest.
 * @param bucketId - The ID of the target bucket.
 * @param storageRoot - The root directory of the Neusnet storage pool.
 * @param virtualPath - The virtual path this folder represents within the protocol.
 * @param ignoreList - A set of filenames to skip (e.g., .DS_Store, .git).
 * @param options - Optional progress callback and indentation.
 * @returns An object containing the final Merkle root hash, total size and file count.
 */
export async function ingestObjectWorker(
  objectPath: string,
  objectType: "file" | "directory",
  bucketId: string,
  storageRoot: string,
  virtualPath: string,
  ignoreList: Set<string>,
  options: IngestOptions = {},
): Promise<IngestResult> {
  const { onProgress, indent = "" } = options;

  return new Promise((resolve, reject) => {
    // Bun supports importing .ts files directly as workers. In a compiled binary this module is
    // bundled into the entry, and the worker (an extra entrypoint) is embedded relative to src/.
    const isCompiled = import.meta.path.startsWith("/$bunfs");
    const workerUrl = isCompiled
      ? new URL("./core/workers/ingest.worker.js", import.meta.url)
      : new URL("./workers/ingest.worker.ts", import.meta.url);
    const worker = new Worker(workerUrl);

    worker.onmessage = (event: MessageEvent) => {
      const { type, data, error } = event.data;

      if (type === "progress") {
        onProgress?.(data);
      } else if (type === "result") {
        worker.terminate();
        resolve(data);
      } else if (type === "error") {
        worker.terminate();
        reject(new Error(error));
      }
    };

    worker.onerror = (error: ErrorEvent) => {
      worker.terminate();
      reject(error);
    }

    // Send the job to the worker
    worker.postMessage({
      objectPath,
      objectType,
      bucketId,
      storageRoot,
      virtualPath,
      ignoreList: Array.from(ignoreList),
      indent,
    });
  });
}
