import type { BucketIndex, FileMetadata, Manifest } from "../types";
import { getPoolPath } from "./storage";

/**
 * Resolves a protocol path (e.g., /music/song.mp3) to its file metadata
 * by traversing the sharded Merkle tree.
 */
export async function resolveProtocolPath(
  manifest: Manifest,
  path: string,
  storageRoot: string,
): Promise<FileMetadata | null> {
  // 1. Find the bucket that owns this path
  // We sort buckets by length descending to find the "deepest" match first
  const sortedBucket = [...manifest.content.buckets]
    .sort((a, b) => {
       // Primary sort: Length descending (Specificity)
      if (b.path.length !== a.path.length) {
        return b.path.length - a.path.length;
      }
      // Secondary sort: Lexicographical (Determinism/Consistency)
      return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
    });

    const bucket = sortedBucket.find(bucket => {
      const bucketPath = bucket.path.endsWith("/") ? bucket.path : `${bucket.path}/`;
      const searchPath = path.endsWith("/") ? path : path + "/";

      return searchPath.startsWith(bucketPath) || path === bucket.path;
    });

    if (!bucket) return null;

    // 2. Load the Shard Index from the pool
    const [algo, hash] = bucket.indexHash.split(":");
    if (algo !== "sha256" || !hash) return null;

    const indexPath = getPoolPath(hash, storageRoot);
    const indexFile = Bun.file(indexPath);
    if (!(await indexFile.exists())) return null;

    const index: BucketIndex = await indexFile.json();

    // 3. Find the file in the shard
    // We normalize the search to handle the leading slash
    const cleanPath = path.startsWith("/") ? path.slice(1) : path;
    const bucketPrefix = bucket.path.startsWith("/") ? bucket.path.slice(1) : bucket.path;

    // Calculate the relative path within the bucket
    const relativePath = cleanPath.startsWith(bucketPrefix)
      ? cleanPath.slice(bucketPrefix.length).replace(/^\/+/, '')
      : cleanPath;

    return index.files.find(file => file.path === relativePath) || null;
}