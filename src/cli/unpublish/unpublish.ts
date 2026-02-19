import { calculateHash } from "../../core/hash";
import { canonicalStringify, loadManifest } from "../../core/manifest";
import { getPoolPath } from "../../core/storage";
import type { BucketIndex } from "../../types";

/**
 * Unpublish a resource from the Neusnet node.
 *
 * @param uri - The URI of the resource to unpublish (e.g., neus://my.domain/photos/cat.jpg).
 * @param storageRoot - The root directory of the Neusnet storage.
 * @returns True if the resource was unpublished, false otherwise.
 */
export async function unpublishAction(
  uri: string,
  storageRoot: string
): Promise<boolean> {
  // 1. Parse URI (e.g., neus://my.domain/photos/cat.jpg)
  const url = new URL(uri.replace("neus://", "http://"));
  const domain = url.host;
  const targetPath = decodeURIComponent(url.pathname);

  console.log(`🗑️  Unpublishing ${uri}...`);

  // 2. Load Manifest
  const manifestPath = `${storageRoot}/neusnet.manifest.json`;
  const manifest = await loadManifest(manifestPath, domain);
  if (!manifest) throw new Error("Manifest not found");

  // 3. Identify and Update Bucket
  const bucket = manifest.content.buckets.find(b => targetPath.startsWith(b.path));
  if (!bucket) throw new Error("Path not found in any bucket");

  // Load the current index from the pool
  const index_hash = bucket.index_hash.replace("sha256:", "");
  const indexPath = getPoolPath(index_hash, storageRoot);
  const bucketIndex: BucketIndex = await Bun.file(indexPath).json();

  // 4. Prune Files
  // Filter out the exact file OR everything under the folder if targetPath is a dir
  const relativeTargetPath = targetPath.slice(bucket.path.length).replace(/^\//, "");

  const originalCount = bucketIndex.files.length;
  bucketIndex.files = bucketIndex.files.filter(file => {
    // Protocol Guard: Use strict comparison, no localeCompare
    return file.path !== relativeTargetPath && !file.path.startsWith(relativeTargetPath + "/");
  });

  if (bucketIndex.files.length === originalCount) {
    console.warn(`⚠️  Resource not found: ${targetPath}`);
    return false; // Nothing was removed
  }

  // 5. Commit Changes
  // Save new BucketIndex
  const newIndexContent = JSON.stringify(bucketIndex);
  const newIndexHash = await calculateHash(Buffer.from(newIndexContent));
  const newIndexPath = getPoolPath(newIndexHash, storageRoot);
  await Bun.write(newIndexPath, newIndexContent);

  // Update Bucket reference
  bucket.index_hash = `sha256:${newIndexHash}`;
  bucket.file_count = bucketIndex.files.length;
  bucket.total_size = bucketIndex.files.reduce((acc, f) => acc + f.size, 0);

  // Save updated manifest
  const newManifestContent = canonicalStringify(manifest);
  await Bun.write(manifestPath, newManifestContent);

  console.log(`✨ Successfully unpublished from manifest.`);
  return true;
}