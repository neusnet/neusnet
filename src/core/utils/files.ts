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
export async function esnureDirectory(path: string) {
  await mkdir(dirname(path), { recursive: true });
}