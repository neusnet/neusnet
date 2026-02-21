/**
 * CAS - Content Addressable Storage
 *
 * This module handles the storage of files in a content-addressable manner.
 */

import { readdir } from "fs/promises";
import { join, relative } from "path";
import type { BucketDraft, BucketIndex, FileMetadata, Manifest, PublishOptions } from "../../types";
import { getPoolPath, storeContent } from "../storage";

/**
 * Processes the content-addressable storage by hashing and storing the files.
 *
 * @param filePaths
 * @param folder
 * @param options
 * @returns
 */
export async function processContentAddressableStorage(
  filePaths: string[],
  baseFolder: string,
  options: PublishOptions,
): Promise<FileMetadata[]> {
  const filesMetadata: FileMetadata[] = [];

  for (const filePath of filePaths) {
    const relativePath = relative(baseFolder, filePath);
    // Construct the virtual protocol path (ensuring no leading /)
    // It uses options.path to prefix the files within the bucket
    let pathPrefix = (options.path || "");
    const virtualPath = join(pathPrefix, relativePath).replace(/^\/+/, "");

    console.log(`  ▲ ${virtualPath}`);

    const fileBlob = Bun.file(filePath);
    const mime_type = fileBlob.type || "application/octet-stream";

    const meta = await storeContent(filePath, options.storageRoot, virtualPath);
    meta.mime_type = mime_type;
    filesMetadata.push(meta);
  }

  return filesMetadata;
}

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
 * Walks the directory and returns a list of file paths.
 *
 * @param dir
 * @param ignoreList
 * @returns
 */
export async function walkDir(path: string, ignoreList: Set<string>): Promise<string[]> {
  const stats = await Bun.file(path).stat();

  // If it's a file, return it
  if (!stats.isDirectory()) {
    return [path];
  }

  const entries = await readdir(path, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;

    const fullPath = `${path}/${entry.name}`;

    if (ignoreList.has(entry.name.toLocaleLowerCase())) {
      console.log(`Skipping ignored file: ${fullPath}`);
      continue;
    }

    if (entry.isDirectory()) {
      // RECURSE: setp into the folder
      const subFiles = await walkDir(fullPath, ignoreList);
      files.push(...subFiles);
    } else {
      files.push(fullPath);
    }
  }

  return files;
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
async function mergeBucketFiles(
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

