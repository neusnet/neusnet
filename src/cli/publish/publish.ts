import { readdir } from "fs/promises";
import { dirname, join, relative } from "path";
import { createBucketIndex, createBucketPointer, createManifest } from "../../core/manifest";
import { getPoolPath, storeContent, storeJsonAsBlob } from "../../core/storage";
import type { Bucket, BucketDraft, BucketIndex, FileMetadata, Manifest, PublishOptions } from "../../types";

/**
 * The main entry point for the publish action.
 *
 * @param folder
 * @param options
 */
export async function publishAction(
  folder: string,
  options: {
    bucket: string,
    path: string,
    storage: string,
    domain?: string;
    key?: string;
  }
) {
  // 1. Resolve Identity (Domain and Private Key)
  const domain = await resolveIdentity(options);
  const privateKey = await resolvePrivateKey(options);

  // 2. Scan for Files
  const stats = await Bun.file(folder).stat();
  const isFile = !stats.isDirectory();
  const baseFolder = isFile ? dirname(folder) : folder;

  const ignoreList = await getIgnoreList();
  const filePaths = await walkDir(folder, ignoreList);

  console.log(`Publishing ${filePaths.length} files to bucket: ${options.bucket}`);

  // 3. Process & Hash ("CAS- Content-Addressable Storage" loop)
  const filesMetadata = await processContentAddressableStorage(filePaths, baseFolder, options);

  console.log("Done.\n");

  // 4. Finalize & Sign Manifest
  const manifestPath = join(options.storage, "neusnet.manifest.json");
  const manifest = await loadManifest(manifestPath, domain);

  let bucketTray: BucketDraft[] = await prepareBucketTray(manifest, filesMetadata, options, options.storage);

  const bucketPointers: Bucket[] = [];
  for (const draft of bucketTray) {
    // 1.Transform the draft into a deterministic BucketIndex
    const index = createBucketIndex(draft)

    // 2. store that index as a content-addressed JSON blob in the pool
    const indexHash = await storeJsonAsBlob(index, options.storage);

    // 3. Create the lightweight Pointer that the root manifest will reference
    const pointer = createBucketPointer(index, indexHash, draft);
    bucketPointers.push(pointer);

    console.log(`📦 Sharded bucket [${draft.id}] -> ${indexHash}`);
  }

  // Generate the new global manifest
  const newManifest: Manifest = createManifest(domain, bucketPointers, privateKey);

  // Atomic write to disk
  await Bun.write(manifestPath, JSON.stringify(newManifest, null, 2));

  console.log(`\n Successfully published to ${manifestPath}`);
}

/**
 * Loads the manifest from the given path.
 * If the manifest does not exist, it returns a new manifest with the given domain.
 * If the manifest exists but the domain does not match, it returns a new manifest with the given domain.
 * @param manifestPath
 * @param domain
 * @returns
 */
async function loadManifest(manifestPath: string, domain: string): Promise<Manifest | null> {
  const manifestFile = Bun.file(manifestPath);
  let manifest: Manifest | null = null;

  if (!(await manifestFile.exists())) {
    return null;
  }

  try {
    manifest = await manifestFile.json();
    if (manifest!.domain !== domain) {
      console.warn(`Domain mismatch: Existing manifest is for ${manifest!.domain}.`);
    }
  } catch (err) {
    console.warn("Could not parse existing manifest. Starting fresh.");
  }

  return manifest;
}

/**
 * Prepares the bucket tray by adding the new bucket to the manifest.
 *
 * @param manifest
 * @param filesMetadata
 * @param options
 * @returns
 */
async function prepareBucketTray(
  manifest: Manifest | null,
  filesMetadata: FileMetadata[],
  options: PublishOptions,
  storageRoot: string
): Promise<BucketDraft[]> {
  const newBucketId = options.bucket || "root";
  let bucketDraft: BucketDraft = {
    id: newBucketId,
    path: `/${newBucketId}`,
    description: `Published via Neusnet CLI`,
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
    const hash = bucket.indexHash.split(":")[1];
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

    const hash = existingBucket.indexHash.split(":")[1];
    const indexPath = getPoolPath(hash!, storageRoot);
    const index: BucketIndex = await Bun.file(indexPath).json();

    for (const file of index.files) {
      fileMap.set(file.path, file);
    }

    for (const file of filesMetadata) {
      fileMap.set(file.path, file);
    }

    bucketDraft.files = Array.from(fileMap.values());
    console.log(`✔ Merged: ${existingBucket.fileCount} existing + ${filesMetadata.length} new files.`);
  }

  return bucketDraft;
}

/**
 * Processes the content-addressable storage by hashing and storing the files.
 *
 * @param filePaths
 * @param folder
 * @param options
 * @returns
 */
async function processContentAddressableStorage(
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
    const mimeType = fileBlob.type || "application/octet-stream";

    const meta = await storeContent(filePath, options.storage, virtualPath);
    meta.mimeType = mimeType;
    filesMetadata.push(meta);
  }

  return filesMetadata;
}

/**
 * Walks the directory and returns a list of file paths.
 *
 * @param dir
 * @param ignoreList
 * @returns
 */
async function walkDir(path: string, ignoreList: Set<string>): Promise<string[]> {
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
 * Resolves the identity (domain) from the options or environment variables.
 *
 * @param options
 * @returns
 */
async function resolveIdentity(options: any): Promise<string> {
  const domain = options.domain || process.env.NEUS_DOMAIN;
  if (!domain) {
    throw new Error("Missing Domain. Use --domain or set NEUS_DOMAIN in .env");;
  }

  return domain;
}

/**
 * Resolves the private key from the options or environment variables.
 *
 * @param options
 * @returns
 */
async function resolvePrivateKey(options: any): Promise<string> {
  let privateKey = options.key || process.env.NEUS_KEY;
    if (!privateKey) {
    throw new Error("Missing Private Key. Use --key or set NEUS_KEY in .env");;
  }

  const isHex = /^[0-9a-fA-F]{64}$/.test(privateKey);
  if (!isHex) {
    const keyFile = Bun.file(privateKey);
    if (await keyFile.exists()) {
      console.log(`Loading key from file: ${privateKey}`);
      privateKey = (await keyFile.text()).trim();
    } else {
      throw new Error("Private Key must be a 64-char hex string or a valid file path.");
    }
  }

  return privateKey;
}

/**
 * Reads NEUSNET_IGNORE from env and returns a Set of normalized ignore patterns.
 * Handles empty strings and whitespace correctly.
 *
 * @returns {Set<string>} A set of normalized ignore patterns.
 */
async function getIgnoreList(): Promise<Set<string>> {
  const raw = process.env.NEUS_IGNORE || "thumbs.db,desktop.ini";

  const patterns = raw.split(",")
    .map(s => s.trim().toLocaleLowerCase())
    .filter(s => s.length > 0);

  return new Set(patterns);
}