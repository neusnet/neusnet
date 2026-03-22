import { mkdir } from "fs/promises";
import { dirname } from "path";
import type { BucketIndex, FileMetadata } from "../../types";
import { calculateFileHash } from "../hash";
import { getPoolPath, loadBucketIndex } from "../storage";
import { joinProtocolPaths } from "./paths";

/**
 * Reads NEUSNET_IGNORE from env and returns a Set of normalized ignore patterns.
 * Handles empty strings and whitespace correctly.
 *
 * @returns {Set<string>} A set of normalized ignore patterns.
 */
export async function getIgnoreList(): Promise<Set<string>> {
  const raw = process.env.NEUS_IGNORE || "thumbs.db,desktop.ini";

  const patterns = raw.split(",")
    .map(s => s.trim().toLocaleLowerCase())
    .filter(s => s.length > 0);

  return new Set(patterns);
}

/**
 * Walks the directory and returns a list of file paths.
 *
 * @param dir
 * @param ignoreList
 * @returns
 */
export async function walkDir(
  currentHash: string,
  currentVirtualPath: string,
  storageRoot: string,
  results: { meta: FileMetadata, virtualPath: string }[],
): Promise<void> {
  const [_, expectedHash]  = currentHash.split((":"));
  const indexPath = getPoolPath(expectedHash!, storageRoot);
  const indexFile = Bun.file(indexPath);
  if (!(await indexFile.exists())) return;

  // MERKLE INTEGRITY CHECK
  const actualHash = await calculateFileHash(indexPath);
  if (actualHash !== expectedHash) {
    console.warn(`🚨 Merkle Integrity Violation in walkDir: Expected ${expectedHash}, got ${actualHash}`);
    return;
  }

  const index: BucketIndex = await loadBucketIndex(expectedHash!, storageRoot);

  for (const entry of index.entries) {
    const entryPath = joinProtocolPaths(currentVirtualPath, entry.name);
    if (entry.type === "file") {
      results.push({
        meta: {
          path: entryPath,
          hash: entry.hash,
          size: entry.size,
          mime_type: entry.mime_type || "application/octet-stream",
          modified: entry.modified,
        },
        virtualPath: entryPath,
      });
    } else {
      // RECURSE: if directory keep walking down the tree
      await walkDir(entry.hash, entryPath, storageRoot, results);
    }
  }
}

/**
 * Ensures that the directory containing the given path exists.
 *
 * @param path The path to the file.
 */
export async function ensureDirectory(path: string) {
  await mkdir(dirname(path), { recursive: true });
}

/**
 * Copies a file locally while reporting progress.
 * Useful for extracting large files from the pool to the destination directory.
 * 
 * @param source Path to the source file
 * @param destination Path to the destination file
 * @param onProgress Callback invoked periodically with the number of bytes copied
 */
export async function copyFileWithProgress(
  source: string,
  destination: string,
  onProgress?: (bytesCopied: number) => void
): Promise<void> {
  const { createReadStream, createWriteStream } = await import("node:fs");
  const reader = createReadStream(source);
  const writer = createWriteStream(destination);
  
  let extracted = 0;
  let lastUpdateAt = 0;
  
  await new Promise<void>((resolve, reject) => {
    reader.on("data", (chunk: Buffer) => {
      extracted += chunk.length;
      const now = Date.now();
      if (lastUpdateAt === 0 || now - lastUpdateAt > 100) {
        lastUpdateAt = now;
        onProgress?.(extracted);
      }
    });
    
    writer.on("finish", resolve);
    writer.on("error", reject);
    reader.on("error", reject);
    
    reader.pipe(writer);
  });
}