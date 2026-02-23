import { join } from "path";
import { ingestFolder } from "../../core/ingest";
import { getPublicKey } from "../../core/keys";
import { canonicalStringify, createManifest, loadManifest } from "../../core/manifest";
import { getIgnoreList } from "../../core/utils/files";
import { resolveIdentity } from "../../core/utils/id";
import { resolvePrivateKey } from "../../core/utils/keys";
import { joinProtocolPaths, normalizePath } from "../../core/utils/paths";
import type { Bucket } from "../../types";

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
    root?: boolean;
  }
): Promise<void> {
  // 1. Resolve Identity (Domain and Private Key)
  const domain = await resolveIdentity(options);
  const privateKey = await resolvePrivateKey(options);
  const publicKey = getPublicKey(privateKey);
  const publicKeyHex = Buffer.from(publicKey).toString('hex');
  const ignoreList = await getIgnoreList();

  // 1. Calculate the final virtual mount path
  // Logic: We standardize to NO leading/trailing slashes for consistent lookups.
  let mountPath = normalizePath(options.path).replace(/\/+$/, "");

  // Protocol Guardrail: Selective Namespacing
  // 1. If --root is specified, we skip any bucket namespacing.
  // 2. If the bucket ID is 'root', we treat it as the domain's primary content (literal root).
  // 3. Otherwise, we namespace the data under the bucket ID (e.g. /media/).
  if (!options.root && options.bucket !== "" && options.bucket !== "root") {
    mountPath = joinProtocolPaths(options.bucket, mountPath);
  }

  console.log(`📡 Identity: ${domain}`);
  console.log(`🔑 Signing with Key: ${publicKeyHex}`);

  // 2. Load the Manifest
  const manifestPath = join(options.storageRoot, "neusnet.manifest.json");
  const oldManifest = await loadManifest(manifestPath, domain);

  // 3. RECURSIVE INGESTION: Kicks off the Merkle-DAG build
  console.log(`📂 Ingesting folder: ${folder}...`);
  const result = await ingestFolder(folder, options.bucket, options.storageRoot, mountPath, ignoreList);

  // 4. Update Bucket List
  // Logic: A bucket is identified by both its ID AND its virtual path.
  // This allows multiple folders (e.g., /Indie and /Vocaloid) to coexist
  // under the same logical bucket ID (e.g., 'music') without overriding each other.
  const otherBuckets = oldManifest?.content.buckets.filter(bucket =>
    !(bucket.id === options.bucket && bucket.path === mountPath)
  ) || [];

  const newBucket: Bucket = {
    id: options.bucket,
    path: mountPath,
    description: "Published via Neusnet CLI",
    total_size: result.size,
    file_count: result.count,
    index_hash: result.hash,
  }

  const bucketPointers = [...otherBuckets, newBucket];

  // 5. Generate and Sign new manifest
  const newManifest = createManifest(domain, bucketPointers, privateKey);
  await Bun.write(manifestPath, canonicalStringify(newManifest));

  console.log(`\n ✅ Successfully published to ${manifestPath}`);
}