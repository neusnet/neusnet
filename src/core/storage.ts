import { copyFile, mkdir, stat } from 'fs/promises';
import { dirname, join } from 'path';
import type { FileMetadata } from '../types';
import { calculateFileHash } from './hash';

/**
 * Determines the storage path for a given content hash.
 *
 * Example:
 * Hash: "abcdef123456..."
 * Path: <root>/var/pool/neusnet/sha256/ab/cd/ef/abcdef123456...
 */
export function getPoolPath(hash: string, storageRoot: string): string {
    // 1. Validate the hash
    if (hash.length < 6) {
        throw new Error("Invalid hash: too short");
    }

    // 2. Fragment the hash
    const dir1 = hash.substring(0, 2);
    const dir2 = hash.substring(2, 4);
    const dir3 = hash.substring(4, 6);

    // 3. Construct the absolute path
    return join(
        storageRoot, // The base mount point (e.g. /var/spool/ or ~/.config)
        "pool",      // The protocol-specific namespace
        "sha256",    // The hashing algorithm bucket
        dir1,        // Sharding level 1
        dir2,        // Sharding level 2
        dir3,        // Sharding level 3
        hash         // The actual content blob/fingerprint
    );
}

/**
 * Imports a file from the local filesystem into the Neusnet content pool.
 *
 * @param filePath - The absolute path to the source file on the local disk.
 * @param storageRoot - The root directory of the Neusnet storage (e.g., ~/.neusnet | /var/pool/neusnet).
 * @param virtualPath - The relative path within the domain (e.g. "docs/readme.md").
 * @returns A Promise that resolves to the FileMetadata (hash, size, etc.)
 *
 * @example
 * const meta = await storeContent("/home/user/img.png", "~/.neusnet", "photos/img.png");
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

    const stats = await stat(filePath);

    return {
        path: virtualPath,
        hash: `sha256:${hash}`,
        size: stats.size,
        mimeType: "application/octet-stream",
        modified: stats.mtime.toISOString(),
    };
}