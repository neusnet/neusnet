import type { BucketIndex, FileMetadata, Manifest } from "../types";
import { getPoolPath } from "./storage";
import { compareProtocolStrings, ensureTrailingSlash, stripBucketPrefix } from "./utils/paths";

/**
 * Resolves a protocol path (e.g., /music/song.mp3) to its file metadata
 * by traversing the sharded Merkle tree.
 */
export async function resolveProtocolPath(
  manifest: Manifest,
  path: string,
  storageRoot: string,
): Promise<FileMetadata | null> {
  // 1. Deterministic sort using our encapsulated comparator
  const sortedBucket = [...manifest.content.buckets]
    .sort((a, b) => {
      // Primary sort: Length descending (Specificity)
      if (b.path.length !== a.path.length) {
        return b.path.length - a.path.length;
      }
      // Secondary sort: Lexicographical (Determinism/Consistency)
      return compareProtocolStrings(a.path, b.path);
    });

  // 2. Clearer bucket lookup
  const bucket = sortedBucket.find(b => {
    const bPath = ensureTrailingSlash(b.path);
    const sPath = ensureTrailingSlash(path);
    return sPath.startsWith(bPath) || path === b.path;
  });

  if (!bucket) return null;

  // 3. Load the Shard Index from the pool
  const [algo, hash] = bucket.index_hash.split(":");
  if (algo !== "sha256" || !hash) return null;

  const indexPath = getPoolPath(hash, storageRoot);
  const indexFile = Bun.file(indexPath);
  if (!(await indexFile.exists())) return null;

  const index: BucketIndex = await indexFile.json();

  // 4. Find the file in the shard
  const relativePath = stripBucketPrefix(path, bucket.path);

  return index.files.find(file => file.path === relativePath) || null;
}