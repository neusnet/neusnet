import { join } from "path";
import { sanitizeHash, validateHash } from "../hash";

/**
 * THEORY OF OPERATION: Sharded Physical Path Resolution
 * ---------------------------------------------------
 * This utility maps a protocol content-hash to a physical location on disk.
 * It implements the triple-sharding logic (e.g. ab/cd/ef/) used by the pool.
 */

/**
 * Determines the storage path for a given content hash.
 *
 * Example:
 * Hash: "sha256:abcdef123..."
 * Path: <storageRoot>/pool/sha256/ab/cd/ef/abcdef123...
 *
 * @param hash The content hash (prefixed or raw).
 * @param storageRoot The root directory of Neusnet storage.
 * @returns The absolute path to the blob within the sharded pool.
 */
export function getPoolPath(hash: string, storageRoot: string): string {
  // 1. Sanitize: Strip protocol prefix
  const hex = sanitizeHash(hash);

  // 2. Strict Validation: Prevent path traversal
  validateHash(hex);

  // 3. Fragment for sharding
  const dir1 = hex.substring(0, 2);
  const dir2 = hex.substring(2, 4);
  const dir3 = hex.substring(4, 6);

  return join(
    storageRoot,
    "pool",
    "sha256",
    dir1,
    dir2,
    dir3,
    hex
  );
}
