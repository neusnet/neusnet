/**
 * THEORY OF OPERATION: Triple-Sharded Content-Addressable Storage (CAS)
 * -------------------------------------------------------------------
 * This module manages the physical persistence of all protocol data (Blobs and Indices).
 * Neusnet uses a CAS model where the filename is the SHA-256 fingerprint of the content.
 *
 * To prevent directory performance degradation on large datasets, a "Triple-Shard" strategy is implemented:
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
import type { BucketIndex, FileMetadata } from '../types';
import { calculateHash, sanitizeHash } from './hash';
import { canonicalStringify } from './manifest';
import { getPoolPath } from './utils/sharding';
import { yieldEverySize } from './utils/yield';

export { getPoolPath } from './utils/sharding';

/**
 * High-level utility to load a BucketIndex from the shard pool.
 * Standardizes the pattern of reading and JSON-parsing protocol indices.
 *
 * @param hash The index hash (prefixed or raw).
 * @param storageRoot The root directory of Neusnet storage.
 * @returns The parsed BucketIndex.
 */
export async function loadBucketIndex(hash: string, storageRoot: string): Promise<BucketIndex> {
  const path = getPoolPath(hash, storageRoot);
  const file = Bun.file(path);

  if (!(await file.exists())) {
    throw new Error(`Protocol Violation: Missing manifest shard ${hash}`);
  }

  return await file.json();
}

/**
 * Imports a file from the local filesystem into the Neusnet content pool.
 *
 * @description
 * This function implements a synchronous-style single-pass I/O strategy.
 * It reads the source file once, calculating the SHA-256 hash while
 * simultaneously writing it to a temporary location. This prevents
 * double-reading large files (O(1) instead of O(2) passes).
 *
 * @param filePath - The absolute path to the source file on the local disk.
 * @param storageRoot - The root directory of the Neusnet storage.
 * @param virtualPath - The relative path within the domain.
 * @returns A Promise that resolves to the FileMetadata.
 */
export async function storeContent(
  filePath: string,
  storageRoot: string,
  virtualPath: string,
): Promise<FileMetadata> {
  const tmpDir = join(storageRoot, "tmp");
  await mkdir(tmpDir, { recursive: true });
  const tmpPath = join(tmpDir, `ingest-${crypto.randomUUID()}`);

  const sourceFile = Bun.file(filePath);
  const hasher = new Bun.CryptoHasher("sha256");
  const writer = Bun.file(tmpPath).writer();

  let size = 0;
  const stream = sourceFile.stream();

  let lastYieldSize = 0;
  // Single-pass: Hash while writing
  for await (const chunk of stream) {
    hasher.update(chunk);
    writer.write(chunk);
    writer.flush(); // Force immediate dump to OS disk buffer
    size += chunk.length;

    // YIELDING: Standard protocol relief via utility
    lastYieldSize = await yieldEverySize(size, lastYieldSize);
  }
  writer.end();

  // Hint GC to clean up the stream objects immediately
  Bun.gc(false);

  const hash = hasher.digest("hex");
  const poolPath = getPoolPath(hash, storageRoot);

  // Atomically move to the pool (or copy+delete if across devices)
  await mkdir(dirname(poolPath), { recursive: true });

  // Use rename for atomicity if on same partition, fallback to copy if not
  try {
    const { rename } = await import("fs/promises");
    await rename(tmpPath, poolPath);
  } catch (err) {
    await copyFile(tmpPath, poolPath);
    const { unlink } = await import("fs/promises");
    await unlink(tmpPath);
  }

  const stats = await sourceFile.stat();

  return {
    path: virtualPath,
    hash: `sha256:${hash}`,
    size: size,
    mime_type: sourceFile.type || "application/octet-stream",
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
