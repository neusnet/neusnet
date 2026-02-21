/**
 * This module handles the storage of files in a content-addressable manner.
 */

import type { BucketDraft, BucketIndex, FileMetadata, Manifest, PublishOptions } from "../../types";
import { getPoolPath } from "../storage";

/**
 * Prepares the bucket tray by adding the new bucket to the manifest.
 *
 * @param manifest
 * @param filesMetadata
 * @param options
 * @returns
 */

export async function prepareBucketTray(
  manifest: Manifest | null,
  filesMetadata: FileMetadata[],
  options: PublishOptions,
  storageRoot: string
): Promise<BucketDraft[]> {
  const newBucketId = options.bucket || "root";
  let bucketDraft: BucketDraft = {
    id: newBucketId,
    path: `/${newBucketId}`,
    description: `Published via Neus CLI`,
    files: filesMetadata,
  };

  // If no manifest exists, return the new bucket
  if (!manifest) {
    return [bucketDraft];
  }

  // Filter out the old bucket if it exists
  let bucketTray: BucketDraft[] = [];

  for (const bucket of (manifest?.content.buckets || [])) {
    if (bucket.id === newBucketId) continue;

    // Convert Pointer back to Draft for the Tray
    const hash = bucket.index_hash.split(":")[1];
    const index: BucketIndex = await Bun.file(getPoolPath(hash!, storageRoot)).json();

    bucketTray.push({
      id: bucket.id,
      path: bucket.path,
      description: bucket.description,
      files: index.files
    });
  }

  // If the replace flag is set, replace the entire bucket content
  if (options.replace) {
    console.log(`⚠️  --replace flag set. Wiping existing content for bucket: ${newBucketId}`);
    // Do nothing: bucket draft is already prepared
  } else {
    // Merge the files with the existing bucket
    bucketDraft = await mergeBucketFiles(newBucketId, manifest, filesMetadata, bucketDraft, storageRoot);
  }

  bucketTray.push(bucketDraft);

  return bucketTray;
}

/**
 * Merges the files of the new bucket with the files of the existing bucket.
 *
 * @param newBucketId
 * @param manifest
 * @param filesMetadata
 * @param bucketDraft
 * @returns
 */
export async function mergeBucketFiles(
  newBucketId: string,
  manifest: Manifest,
  filesMetadata: FileMetadata[],
  bucketDraft: BucketDraft,
  storageRoot: string
): Promise<BucketDraft> {
  const existingBucket = manifest.content.buckets.find(bucket => bucket.id === newBucketId);
  if (existingBucket) {
    const fileMap = new Map<string, FileMetadata>();

    const hash = existingBucket.index_hash.split(":")[1];
    const indexPath = getPoolPath(hash!, storageRoot);
    const index: BucketIndex = await Bun.file(indexPath).json();

    for (const file of index.files) {
      fileMap.set(file.path, file);
    }

    for (const file of filesMetadata) {
      fileMap.set(file.path, file);
    }

    bucketDraft.files = Array.from(fileMap.values());
    console.log(`✔ Merged: ${existingBucket.file_count} existing + ${filesMetadata.length} new files.`);
  }

  return bucketDraft;
}