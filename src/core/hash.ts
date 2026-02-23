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
 * Calculates the Merkle root of a list of hashes.
 *
 * @param hashes - The list of hashes to calculate the Merkle root of.
 * @returns The Merkle root.
 */
export function calculateMerkleRoot(hashes: string[]): string {
  const hashEngine = createHash('sha256');

  const sortedHashes = [...hashes].sort();
  for (const sig of sortedHashes) {
    hashEngine.update(sig);
  }

  return `sha256:${hashEngine.digest('hex')}`;
}
