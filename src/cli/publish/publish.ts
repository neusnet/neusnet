import { dirname, join } from "path";
import { getPublicKey } from "../../core/keys";
import { canonicalStringify, createBucketIndex, createBucketPointer, createManifest, loadManifest } from "../../core/manifest";
import { storeJsonAsBlob } from "../../core/storage";
import { prepareBucketTray, processContentAddressableStorage, walkDir } from "../../core/utils/cas";
import { getIgnoreList } from "../../core/utils/files";
import { resolveIdentity } from "../../core/utils/id";
import { resolvePrivateKey } from "../../core/utils/keys";
import type { Bucket, BucketDraft, Manifest } from "../../types";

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