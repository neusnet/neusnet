import { join } from "path";
import { ingestFolder } from "../../core/ingest";
import { getPublicKey } from "../../core/keys";
import { canonicalStringify, createManifest, loadManifest } from "../../core/manifest";
import { updateMerkleDag } from "../../core/merkle";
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

  // 1. Resolve Namespace Logic
  const bucketId = options.bucket || "root";
  const isRootMount = options.root || bucketId === "root";

  // The "Mount Point" stored in the manifest.
  // For namespaced buckets, this is just the ID (e.g. "public").
  const manifestPathBase = isRootMount ? "" : bucketId;

  // The relative sub-path provided by the user (relative to the bucket)
  const subPath = normalizePath(options.path);

  // The full virtual path for the ingested items (e.g. "public/folder-a")
  const fullPath = joinProtocolPaths(manifestPathBase, subPath);

  console.log(`📡 Identity: ${domain}`);
  console.log(`🔑 Signing with Key: ${publicKeyHex}`);

  // 2. Load the Manifest
  const manifestPath = join(options.storageRoot, "neusnet.manifest.json");
  const oldManifest = await loadManifest(manifestPath, domain);

  const teal = "\x1b[38;5;30m";
  const reset = "\x1b[0m";
  const green = "\x1b[32m";

  // 3. RECURSIVE INGESTION: Kicks off the Merkle-DAG build
  console.log(`\n${teal}📂 Ingesting folder: ${folder}${reset}`);
  
  const result = await ingestFolder(folder, bucketId, options.storageRoot, fullPath, ignoreList, {
    onProgress: (event) => {
      const dim = "\x1b[2m";
      const marker = event.isLast ? "└── " : "├── ";
      const icon = event.type === "directory" ? "📁" : "📄";
      const name = event.type === "directory" ? `${event.name}/` : event.name;
      const color = event.type === "directory" ? teal : "";

      if (event.status === "discovered") {
        if (event.type === "directory") {
          console.log(`${dim}${event.indent}${marker}${reset}${color}${icon} ${name}${reset}`);
        } else {
          process.stdout.write(`${dim}${event.indent}${marker}${reset}${icon} ${name}`);
        }
      } else if (event.status === "stored" && event.type === "file") {
        process.stdout.write(` ${green}[✓]${reset}\n`);
      }
    }
  });

  // 4. Update Bucket List (With Merkle-DAG Deep Merge)
  // Logic: A Bucket is the primary distribution unit. Its identity is its ID.
  // All folders published to that ID are merged into a single Merkle-DAG,
  // ensuring the neusnet.manifest.json only has ONE entry per bucket.
  const existingBucket = oldManifest?.content.buckets.find(b => b.id === bucketId);
  const otherBuckets = oldManifest?.content.buckets.filter(b => b.id !== bucketId) || [];

  let finalBucket: Bucket;

  if (existingBucket) {
    console.log(`🪢  Merging into existing bucket: ${bucketId}...`);
    // subPath is already relative to the bucket root (from step 1)
    if (subPath === "" || subPath === "/") {
      finalBucket = {
        ...existingBucket,
        total_size: result.size,
        file_count: result.count,
        index_hash: result.hash,
        updated: new Date().toISOString()
      };
    } else {
      const merged = await updateMerkleDag(existingBucket.index_hash, subPath, result.hash, options.storageRoot, { size: result.size, count: result.count });
      finalBucket = {
        ...existingBucket,
        total_size: merged.size,
        file_count: merged.count,
        index_hash: merged.hash,
        updated: new Date().toISOString()
      };
    }
  } else {
    // NEW BUCKET: Handling the "Auto-Wrap" for clean manifests
    if (subPath === "" || subPath === "/") {
      finalBucket = {
        id: bucketId,
        path: manifestPathBase,
        description: "Published via Neusnet CLI",
        total_size: result.size,
        file_count: result.count,
        index_hash: result.hash,
      };
    } else {
      // If user provides a sub-path, we create a seed index for the bucket root
      // and inject the content into it so the manifest path remains short.
      const { createBucketIndex } = await import("../../core/manifest");
      const { storeJsonAsBlob } = await import("../../core/storage");

      const seedRoot = createBucketIndex({ id: bucketId, path: manifestPathBase, entries: [] });
      const seedHash = await storeJsonAsBlob(seedRoot, options.storageRoot);

      console.log(`🌱 Initializing bucket namespace: ${manifestPathBase}/`);
      const merged = await updateMerkleDag(
        seedHash,
        subPath,
        result.hash,
        options.storageRoot,
        {
          size: result.size,
          count: result.count
        }
      );

      finalBucket = {
        id: bucketId,
        path: manifestPathBase,
        description: "Published via Neusnet CLI",
        total_size: merged.size,
        file_count: merged.count,
        index_hash: merged.hash,
      };
    }
  }

  const bucketPointers = [...otherBuckets, finalBucket];
  // 5. Generate and Sign new manifest
  const newManifest = createManifest(domain, bucketPointers, privateKey);
  await Bun.write(manifestPath, canonicalStringify(newManifest));

  console.log(`\n ${green}✅ Successfully published to ${manifestPath}${reset}`);
}