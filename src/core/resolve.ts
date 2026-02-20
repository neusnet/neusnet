import type { BucketIndex, FileMetadata, Manifest } from "../types";
import { getPoolPath } from "./storage";
import { compareProtocolStrings, ensureTrailingSlash, normalizePath, stripBucketPrefix } from "./utils/paths";

/**
 * Resolves a protocol path (e.g., /music/song.mp3) to its file metadata
 * by traversing the sharded Merkle tree.
 *
 * @param manifest - The manifest to resolve the path from.
 * @param path - The protocol path to resolve.
 * @param storageRoot - The root directory of the storage pool.
 * @returns The file metadata if found, null otherwise.
 */
export async function resolveProtocolPath(
  manifest: Manifest,
  path: string,
  storageRoot: string,
): Promise<FileMetadata | null> {
  // 1. Deterministic sort using the encapsulated comparator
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

/**
 * Resolves all files under a given virtual path prefix.
 * Useful for folder exports and directory listings.
 *
 * @param manifest - The manifest to resolve the path from.
 * @param path - The virtual path prefix to resolve.
 * @param storageRoot - The root directory of the storage pool.
 * @returns An array of objects containing the file metadata and virtual path.
 */
export async function resolveProtocolPrefix(
  manifest: Manifest,
  path: string,
  storageRoot: string,
): Promise<{ meta: FileMetadata, virtualPath: string }[]> {
  const results: { meta: FileMetadata, virtualPath: string }[] = [];
  const searchPath = ensureTrailingSlash(normalizePath(path));
  const isRootSearch = normalizePath(path) === "";

  for (const bucket of manifest.content.buckets) {
    const bucketPath = normalizePath(bucket.path);
    const bPathSlash = ensureTrailingSlash(bucketPath);

    const isCandidate = isRootSearch ||
      bPathSlash.startsWith(searchPath) ||
      searchPath.startsWith(bPathSlash) ||
      bucketPath === normalizePath(path);

    if (!isCandidate) continue;

    const [algo, hash] = bucket.index_hash.split(":");
    if (algo !== "sha256" || !hash) continue;

    const indexPath = getPoolPath(hash, storageRoot);
    const indexFile = Bun.file(indexPath);
    if (!(await indexFile.exists())) continue;

    const index: BucketIndex = await indexFile.json();
    const bucketBase = bucketPath === "" ? "" : ensureTrailingSlash(bucketPath);

    for (const file of index.files) {
      const fullVirtualPath = (bucketBase + file.path).replace(/^\/+/, "");
      const fullSlashPath = ensureTrailingSlash(fullVirtualPath);

      const isMatch = isRootSearch ||
        fullSlashPath.startsWith(searchPath) ||
        fullVirtualPath === normalizePath(path);

      if (isMatch) {
        results.push({
          meta: file,
          virtualPath: "/" + fullVirtualPath
        });
      }
    }
  }

  return results;
}

/**
 * Safely parses a neus:// URI into its domain and virtual path components.
 *
 * Technical Note: Standard URL parsers treat '#' as a fragment delimiter (client-side
 * anchor). In a web context, everything after '#' is traditionally not sent to the
 * server. This function "re-glues" the fragment back to the path to ensure Neusnet
 * resources with '#' in their name (e.g. "Ticket #123") are resolved correctly as
 * part of the logical path rather than being treated as a UI section.
 *
 * @param uri - The neus:// URI to parse.
 * @returns An object containing the domain and decoded virtual path.
 */
export function parseProtocolUri(uri: string): { domain: string, virtualPath: string } {
  if (!uri.startsWith("neus://")) {
    throw new Error("Invalid protocol. Use neus://");
  }

  // 1. Internal Parsing Hack: Standard URL constructors treat unknown protocols
  // (like neus://) as opaque strings, often failing to extract the hostname.
  // Temporarily use 'http://' to leverage the standard's hierarchical
  // parsing logic in-memory. This involves no network or SSL/TLS overhead.
  const url = new URL(uri.replace("neus://", "http://"));

  const domain = url.hostname;

  // 2. Combine pathname and hash to recapture anything after a '#'
  // In the Neusnet protocol, everything after the domain is part of the path.
  const virtualPath = decodeURIComponent(url.pathname + url.hash);

  return { domain, virtualPath };
}