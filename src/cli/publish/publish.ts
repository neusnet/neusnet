import { readdir } from "fs/promises";
import { dirname, join, relative } from "path";
import { getPublicKey } from "../../core/keys";
import { canonicalStringify, createBucketIndex, createBucketPointer, createManifest, loadManifest } from "../../core/manifest";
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
    storageRoot: string,
    domain?: string;
    key?: string;
  }
) {
  // 1. Resolve Identity (Domain and Private Key)
  const domain = await resolveIdentity(options);
  const privateKey = await resolvePrivateKey(options);
  const publicKey = getPublicKey(privateKey);
  const publicKeyHex = Buffer.from(publicKey).toString('hex');

  console.log(`📡 Identity: ${domain}`);
  console.log(`🔑 Signing with Key: ${publicKeyHex}`);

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
  const manifestPath = join(options.storageRoot, "neusnet.manifest.json");
  const manifest = await loadManifest(manifestPath, domain);

  let bucketTray: BucketDraft[] = await prepareBucketTray(manifest, filesMetadata, options, options.storageRoot);

  const bucketPointers: Bucket[] = [];
  for (const draft of bucketTray) {
    // 1.Transform the draft into a deterministic BucketIndex
    const index = createBucketIndex(draft)

    // 2. store that index as a content-addressed JSON blob in the pool
    const index_hash = await storeJsonAsBlob(index, options.storageRoot);

    // 3. Create the lightweight Pointer that the root manifest will reference
    const pointer = createBucketPointer(index, index_hash, draft);
    bucketPointers.push(pointer);

    console.log(`📦 Sharded bucket [${draft.id}] -> ${index_hash}`);
  }

  // Generate the new global manifest
  const newManifest: Manifest = createManifest(domain, bucketPointers, privateKey);

  // Atomic write to disk
  await Bun.write(manifestPath, canonicalStringify(newManifest));

  console.log(`\n Successfully published to ${manifestPath}`);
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
    const mime_type = fileBlob.type || "application/octet-stream";

    const meta = await storeContent(filePath, options.storageRoot, virtualPath);
    meta.mime_type = mime_type;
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
 * @returns The private key as a Uint8Array
 */
async function resolvePrivateKey(options: any): Promise<Uint8Array> {
  // Priority: 1. Explicit --key flag, 2. identity.key in storage, 3. Env var
  let privateKeyStr = options.key;

  if (privateKeyStr) {
    console.log(`🛡️  Using private key from CLI flag.`);
  }

  if (!privateKeyStr) {
    const localKeyPath = join(options.storageRoot, "identity.key");
    const localKeyFile = Bun.file(localKeyPath);
    if (await localKeyFile.exists()) {
      console.log(`🛡️  Using identity key from: ${localKeyPath}`);
      privateKeyStr = (await localKeyFile.text()).trim();
    }
  }

  if (!privateKeyStr) {
    if (process.env.NEUS_KEY) {
      console.log(`🛡️  Using private key from NEUS_KEY environment variable.`);
      privateKeyStr = process.env.NEUS_KEY;
    }
  }

  if (!privateKeyStr) {
    throw new Error("Missing Private Key. No 'identity.key' found in storage, and no --key or NEUS_KEY provided.");
  }

  const isHex = /^[0-9a-fA-F]{64}$/.test(privateKeyStr);
  if (!isHex) {
    const keyFile = Bun.file(privateKeyStr);
    if (await keyFile.exists()) {
      privateKeyStr = (await keyFile.text()).trim();
    } else {
      throw new Error("Private Key must be a 64-char hex string or a valid file path.");
    }
  }

  // Final validation and conversion to binary
  if (!/^[0-9a-fA-F]{64}$/.test(privateKeyStr)) {
    throw new Error("Resolved Private Key is not a valid 64-char hex string.");
  }

  return new Uint8Array(Buffer.from(privateKeyStr, 'hex'));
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