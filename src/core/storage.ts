import { join } from 'path';

/**
 * Determines the storage path for a given content hash.
 * 
 * Example:
 * Hash: "abcdef123456..."
 * Path: <root>/pool/sha256/ab/cd/ef/abcdef123456...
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
        storageRoot,
        "pool",
        "sha256",
        dir1,
        dir2,
        dir3,
        hash
    );
}