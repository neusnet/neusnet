/**
 * THEORY OF OPERATION: Triple-Sharded Content-Addressable Storage (CAS)
 * -------------------------------------------------------------------
 * This module manages the physical persistence of all protocol data (Blobs and Indices).
 * Neusnet uses a CAS model where the filename is the SHA-256 fingerprint of the content.
 *
 * To prevent directory performance degradation on large datasets, we implement
 * a "Triple-Shard" strategy:
 * 1. The first 6 characters of a hash are used to create a 3-level directory nest.
 * 2. Example: `sha256:abcdef123...` -> `pool/sha256/ab/cd/ef/abcdef123...`
 * 3. This distributes files across 16.7 million possible subdirectories (256^3),
 *    ensuring that no single folder ever contains enough files to slow down
 *    the OS filesystem's inode lookups.
 *
 * All functions in this module (storeContent, storeJsonAsBlob) automatically
 * handle this sharding transparently.
 */

import { copyFile, mkdir } from 'fs/promises';
import { dirname, join } from 'path';
import type { FileMetadata } from '../types';
import { calculateFileHash, calculateHash } from './hash';
import { canonicalStringify } from './manifest';

/**
 * Determines the storage path for a given content hash.
 *
 * Example:
 * Hash: "abcdef123456..."
 * Path: <storageRoot>/pool/sha256/ab/cd/ef/abcdef123456...
 */
export function getPoolPath(hash: string, storageRoot: string): string {
  // 1. Sanitize: Strip protocol prefix if present
  const hex = hash.startsWith("sha256:") ? hash.substring(7) : hash;

  // 2. Strict Validation: Ensure we only handle valid 64-character SHA-256 hex strings.
  // This prevents path traversal attacks (e.g. "../../../") from reaching the filesystem.
  if (!/^[a-f0-9]{64}$/i.test(hex)) {
    throw new Error(`Security Violation: Invalid hash format. Expected 64-character hex, got: ${hex}`);
  }

  // 3. Fragment the CLEAN hex
  const dir1 = hex.substring(0, 2);
  const dir2 = hex.substring(2, 4);
  const dir3 = hex.substring(4, 6);

  // 3. Construct with clean hex as the filename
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

/**
 * Imports a file from the local filesystem into the Neusnet content pool.
 *
 * @param filePath - The absolute path to the source file on the local disk.
 * @param storageRoot - The root directory of the Neusnet storage (e.g., ~/neus | /var/pool/neus).
 * @param virtualPath - The relative path within the domain (e.g. "docs/readme.md").
 * @returns A Promise that resolves to the FileMetadata (hash, size, etc.)
 *
 * @example
 * const meta = await storeContent("/home/user/img.png", "~/neus", "photos/img.png");
 */
export async function storeContent(
  filePath: string,
  storageRoot: string,
  virtualPath: string,
): Promise<FileMetadata> {
  const hash = await calculateFileHash(filePath);
  const poolPath = getPoolPath(hash, storageRoot);

  await mkdir(dirname(poolPath), { recursive: true });
  await copyFile(filePath, poolPath);

  const stats = await Bun.file(filePath).stat();

  return {
    path: virtualPath,
    hash: `sha256:${hash}`,
    size: stats.size,
    mime_type: "application/octet-stream",
    modified: stats.mtime.toISOString(),
  };
}

/**
 * Stores a JSON object as a blob in the Neusnet content pool.
 *
 * @param obj - The JSON object to store.
 * @param storageRoot - The root directory of the Neusnet storage (e.g., ~/neus | /var/pool/neus).
 * @returns A Promise that resolves to the hash of the JSON object.
 */
export async function storeJsonAsBlob<T>(
  obj: T,
  storageRoot: string,
): Promise<string> {
  const content = canonicalStringify(obj);
  const hash = calculateHash(content);
  const poolPath = getPoolPath(hash, storageRoot);

  await mkdir(dirname(poolPath), { recursive: true });
  await Bun.write(poolPath, content);

  return `sha256:${hash}`;
}

/**
 * Initializes the Neusnet storage directory structure.
 * @param storageRoot - The root directory of the Neusnet storage (e.g., ~/neus | /var/pool/neus).
 */
export async function initializeStorage(storageRoot: string) {
  // Ensures the root and sha256 pool exist
  const poolPath = join(storageRoot, "pool", "sha256");

  await mkdir(poolPath, { recursive: true }); // doesn't throw error if dir exists
}
