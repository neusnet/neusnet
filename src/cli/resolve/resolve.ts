import { join } from "path";
import { loadManifest } from "../../core/manifest";
import { getPoolPath } from "../../core/storage";
import type { BucketIndex, FileMetadata, Manifest } from "../../types";
/**
 * CLI Action: Resolves a neus:// URI against a local storage pool.
 */
export async function resolveAction(
  uri: string, options: { storage : string }
) {
  try {
    // 1. Parse using standard URL constructor
    // Note: We replace 'neus://' with 'http://' temporarily because native
    // URL support for unknown protocols can be inconsistent across runtimes.
    const url = new URL(uri.replace("neus://", "http://"));

    if (uri.split(":")[0] !== "neus") {
      throw new Error("Invalid protocol. Use neus://");
    }

    const domain = url.hostname;
    const virtualPath = decodeURIComponent(url.pathname);

    console.log(`🔍 Resolving ${uri} ...`);

    // 2. Load Local Manifest
    const manifestPath = join(options.storage, "neusnet.manifest.json");
    const manifest = await loadManifest(manifestPath, domain);
    if (!manifest) {
      console.error(`❌ Local manifest not found for domain ${domain} at ${manifestPath}`);
      process.exit(1);
    }

    // 3. Perform the Merkle-Sharded Resolution
    const meta = await resolveProtocolPath(manifest, virtualPath, options.storage);
    if (meta) {
      console.log("\n✅ Success!");
      console.log(`   Hash:     ${meta.hash}`);
      console.log(`   Size:     ${(meta.size / 1024).toFixed(2)} KB`);
      console.log(`   Type:     ${meta.mimeType}`);
    } else {
      console.error(`❌ Path '${virtualPath}' not found in domain '${domain}'`);
      process.exit(1);
    }
  } catch (err) {
    console.error("❌ Resolution failed:", (err as Error).message);
    process.exit(1);
  }
}

/**
 * Resolves a protocol path (e.g., /music/song.mp3) to its file metadata
 * by traversing the sharded Merkle tree.
 *
 * @param manifest
 * @param path
 * @param storageRoot
 * @returns
 */
export async function resolveProtocolPath(
  manifest: Manifest,
  path: string,
  storageRoot: string,
): Promise<FileMetadata | null> {
  // 1. Find the most specific bucket (Longest Prefix Match)
  const sortedBuckets = [...manifest.content.buckets].sort((a, b) => {
    if (b.path.length !== a.path.length) {
      return b.path.length - a.path.length;
    }
    return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
  });

  const bucket = sortedBuckets.find(bucket => {
    const bucketPath = bucket.path.endsWith("/") ? bucket.path : bucket.path + "/";
    const searchPath = path.endsWith("/") ? path : path + "/";
    return searchPath.startsWith(bucketPath) || path === bucket.path;
  });

  if (!bucket) return null;

  // 2. Load the Shard Index from the pool
  const [algo, hash] = bucket.indexHash.split(":");
  if (algo !== "sha256" || !hash) return null;

  const indexPath = getPoolPath(hash, storageRoot);
  const index: BucketIndex = await Bun.file(indexPath).json();

  // 3. Find the file in the shard
  const cleanPath = path.startsWith("/") ? path.slice(1) : path;
  const bucketPrefix = bucket.path.startsWith("/") ? bucket.path.slice(1) : bucket.path;

  const relativePath = cleanPath.startsWith(bucketPrefix)
    ? cleanPath.slice(bucketPrefix.length).replace(/^\/+/, '')
    : cleanPath;
  return index.files.find(file => file.path === relativePath) || null;
}