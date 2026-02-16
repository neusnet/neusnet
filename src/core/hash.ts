import { createHash } from 'crypto';
import { createReadStream } from 'fs';

/**
 * Calculates the SHA-256 hash of a file using a streaming approach.
 *
 * Senior Tip: We use streams here to ensure that we can handle files of
 * any size (even GBs) without exhausting the system's memory.
 *
 * @param filePath - The absolute path of the file to hash.
 * @returns A Promise that resolves to the hex-encoded SHA-256 hash.
 *
 * @example
 * const hash = await calculateFileHash("/path/to/file.txt");
 * console.log(hash); // "ede24cba..."
 */
export function calculateFileHash(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hashEngine = createHash('sha256');
    const stream = createReadStream(filePath);

    stream.on('data', (chunk) => hashEngine.update(chunk));
    stream.on('end', () => resolve(hashEngine.digest('hex')));
    stream.on('error', (err) => reject(err));
  });
}

/**
 * Calculates the Merkle root of a list of hashes.
 *
 * @param hashes - The list of hashes to calculate the Merkle root of.
 * @returns The Merkle root.
 */
export function calculateMerkleRoot(hashes: string[]): string {
  const hashEngine = createHash('sha256');

  const sortedHahes = [...hashes].sort();
  for (const sig of sortedHahes) {
    hashEngine.update(sig);
  }

  return `sha256:${hashEngine.digest('hex')}`;
}