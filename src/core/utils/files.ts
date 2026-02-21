/**
 * This module handles file operations.
 */

import { readdir } from "fs/promises";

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
export async function walkDir(path: string, ignoreList: Set<string>): Promise<string[]> {
  const stats = await Bun.file(path).stat();

  // If it's a file, return it
  if (!stats.isDirectory()) {
    return [path];
  }

  const entries = await readdir(path, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;

    const fullPath = `${path}/${entry.name}`;

    if (ignoreList.has(entry.name.toLocaleLowerCase())) {
      console.log(`Skipping ignored file: ${fullPath}`);
      continue;
    }

    if (entry.isDirectory()) {
      // RECURSE: setp into the folder
      const subFiles = await walkDir(fullPath, ignoreList);
      files.push(...subFiles);
    } else {
      files.push(fullPath);
    }
  }

  return files;
}