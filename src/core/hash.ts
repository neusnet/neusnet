import { createHash } from 'crypto';

/**
 * Calculates the SHA-256 hash of a file using a streaming approach.
 *
 * Senior Tip: Streams ensure handling of files of
 * any size (even GBs) without exhausting the system's memory.
 *
 * @param filePath - The absolute path of the file to hash.
 * @returns A Promise that resolves to the hex-encoded SHA-256 hash.
 *
 * @example
 * const hash = await calculateFileHash("/path/to/file.txt");
 * console.log(hash); // "ede24cba..."
 */
export async function calculateFileHash(filePath: string): Promise<string> {
  const file = Bun.file(filePath);
  const hasher = new Bun.CryptoHasher("sha256");

  const stream = file.stream();
  for await (const chunk of stream) {
    hasher.update(chunk);
  }

  return hasher.digest("hex");
}

/**
 * Calculates the hash of a string, buffer or object.
 *
 * @param data - The data to hash
 * @returns The hex-encoded SHA-256 hash
 */
export function calculateHash(data: Uint8Array): string {
  return new Bun.CryptoHasher("sha256").update(data).digest("hex");
}

/**
 * Validates that a string is a valid 64-character SHA-256 hex hash.
 * This is a critical security guardrail against path traversal.
 *
 * @param hash The hash string to validate.
 * @throws Error if the hash is invalid.
 */
export function validateHash(hash: string): void {
  const clean = sanitizeHash(hash);
  if (!/^[a-f0-9]{64}$/i.test(clean)) {
    throw new Error(`Security Violation: Invalid hash format. Expected 64-char hex, got: ${hash}`);
  }
}

/**
 * Checks if a string is a valid 64-character SHA-256 hex hash.
 *
 * @param hash The string to check.
 * @returns True if valid, false otherwise.
 */
export function isHash(hash: string): boolean {
  try {
    validateHash(hash);
    return true;
  } catch {
    return false;
  }
}

/**
 * Strips the 'sha256:' prefix from a hash string if present.
 *
 * @param hash The hash string to sanitize.
 * @returns The raw hex string.
 */
export function sanitizeHash(hash: string): string {
  if (!hash) return "";
  return hash.startsWith("sha256:") ? hash.substring(7) : hash;
}

/**
 * Calculates the Merkle root of a list of hashes.
 *
 * @param hashes - The list of hashes to calculate the Merkle root of.
 * @returns The Merkle root.
 */
export function calculateMerkleRoot(hashes: string[]): string {
  const hashEngine = createHash('sha256');

  // Ensure deterministic ordering for Merkle-DAG consistency
  const sortedHashes = [...hashes].sort();
  for (const sig of sortedHashes) {
    // We update using the raw hex for stability
    hashEngine.update(sanitizeHash(sig));
  }

  return `sha256:${hashEngine.digest('hex')}`;
}
