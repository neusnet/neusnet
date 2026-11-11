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
 */

import { copyFile, mkdir, rename, unlink } from 'fs/promises';
import { dirname, join } from 'path';
import type { BucketIndex, FileMetadata } from '../types';
import { decodeBucketIndex, encodeBucketIndex } from './flatbuffers/codec';
import { calculateHash } from './hash';
import { getPoolPath } from './utils/sharding';
import { yieldEverySize } from './utils/yield';

export { getPoolPath } from './utils/sharding';

/** Largest blob `loadBucketIndex` will read: far above any real directory index, far below a media file. */
export const MAX_INDEX_BYTES = 64 * 1024 * 1024;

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

  // The whole blob is read into memory below: refuse what is clearly a file, not an index.
  if (file.size > MAX_INDEX_BYTES) {
    throw new Error(`Protocol Violation: ${hash} is ${file.size} bytes, too large for a directory index`);
  }

  // Binary indexes
  const buffer = new Uint8Array(await file.arrayBuffer());
  return decodeBucketIndex(buffer);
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
  onProgress?: (bytesRead: number, totalSize: number) => void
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
  let lastUpdateAt = 0;

  // Single-pass: Hash while writing
  for await (const chunk of stream) {
    hasher.update(chunk);
    writer.write(chunk);
    writer.flush(); // Force immediate dump to OS disk buffer
    size += chunk.length;

    const now = Date.now();
    if (lastUpdateAt === 0 || now - lastUpdateAt > 100) {
      lastUpdateAt = now;
      onProgress?.(size, sourceFile.size);
    }

    // YIELDING: Standard protocol relief via utility
    lastYieldSize = await yieldEverySize(size, lastYieldSize);
  }
  writer.end();

  // Hint GC to clean up the stream objects immediately
  Bun.gc(false);

  const hash = hasher.digest("hex");
  await moveIntoPool(tmpPath, getPoolPath(hash, storageRoot));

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
 * Moves a finished tmp file into its sharded pool path.
 * Uses rename for atomicity if on the same partition, falls back to copy+delete if not.
 *
 * @param tmpPath - The fully written (and, for remote blobs, verified) tmp file.
 * @param poolPath - The destination path from getPoolPath.
 */
export async function moveIntoPool(tmpPath: string, poolPath: string): Promise<void> {
  await mkdir(dirname(poolPath), { recursive: true });

  try {
    await rename(tmpPath, poolPath);
  } catch (err) {
    await copyFile(tmpPath, poolPath);
    await unlink(tmpPath);
  }
}

/**
 * Persists a BucketIndex into the Content-Addressable Pool (CAS).
 *
 * THEORY OF OPERATION:
 * 1. ENCODE: Serializes the in-memory BucketIndex into a binary FlatBuffer.
 * 2. HASH: Calculates the SHA-256 fingerprint of the binary blob.
 * 3. SHARD: Atomic-writes the blob to the triple-sharded pool directory.
 *
 * This function marks the point where a directory's state becomes "Immutable"
 * and "Content-Addressed." The returned hash becomes the pointer for its parent
 * Merkle index.
 *
 * @param index - The in-memory BucketIndex object to serialize.
 * @param storageRoot - The root directory of Neusnet storage.
 * @returns A Promise resolving to the prefixed 'sha256:' content hash.
 */
export async function commitBucketIndex(
  index: BucketIndex,
  storageRoot: string,
): Promise<string> {
  const content = encodeBucketIndex(index);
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
