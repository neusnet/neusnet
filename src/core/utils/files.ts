/**
 * This module handles file operations.
 */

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