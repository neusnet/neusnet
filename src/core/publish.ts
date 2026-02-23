import { join } from "path";
import type { Bucket, IngestProgressEvent, PublishResult } from "../types";
import { ingestFolder } from "./ingest";
import { canonicalStringify, createManifest, loadManifest } from "./manifest";
import { updateMerkleDag } from "./merkle";
import { normalizePath } from "./utils/paths";

/**
 * Core Logic: Publishes a local folder to a Neusnet bucket.
 * Handles Merkle-DAG assembly, deep-merging, and manifest signing.
 * 
 * @param folderPath - The local path to the folder to publish.
 * @param options - The options for publishing.
 * @returns The result of the publish operation.
 */
export async function publishFolder(
  folderPath: string,
  options: {
    domain: string;
    privateKey: Uint8Array;
    storageRoot: string;
    bucketId: string;
    virtualPath: string;
    ignoreList: Set<string>;
    onProgress?: (event: IngestProgressEvent) => void;
  }
): Promise<PublishResult> {
  const { domain, privateKey, storageRoot, bucketId, virtualPath, ignoreList, onProgress } = options;

  // 1. INGESTION: Discovery and storage phase
  const result = await ingestFolder(folderPath, bucketId, storageRoot, virtualPath, ignoreList, { onProgress });

  // 2. LOAD MANIFEST
  const manifestPath = join(storageRoot, "neusnet.manifest.json");
  const oldManifest = await loadManifest(manifestPath, domain);

  // 3. MERGE LOGIC: Determine how this content fits into the bucket
  const subPath = normalizePath(virtualPath);
  const existingBucket = oldManifest?.content.buckets.find(b => b.id === bucketId);
  const otherBuckets = oldManifest?.content.buckets.filter(b => b.id !== bucketId) || [];

  let finalBucket: Bucket;

  if (existingBucket) {
    // subPath is already relative to the bucket root (calculated in CLI caller)
    if (subPath === "" || subPath === "/") {
      finalBucket = {
        ...existingBucket,
        total_size: result.size,
        file_count: result.count,
        index_hash: result.hash,
        updated: new Date().toISOString()
      };
    } else {
      const merged = await updateMerkleDag(existingBucket.index_hash, subPath, result.hash, storageRoot, { size: result.size, count: result.count });
      finalBucket = {
        ...existingBucket,
        total_size: merged.size,
        file_count: merged.count,
        index_hash: merged.hash,
        updated: new Date().toISOString()
      };
    }
  } else {
    // NEW BUCKET logic
    if (subPath === "" || subPath === "/") {
      finalBucket = {
        id: bucketId,
        path: subPath, // In this case, subPath is the bucket root
        description: "Published via Neusnet",
        total_size: result.size,
        file_count: result.count,
        index_hash: result.hash,
      };
    } else {
      // Auto-Wrap: Sub-path publish to a non-existent bucket requires a seed root
      const { createBucketIndex } = await import("./manifest");
      const { storeJsonAsBlob } = await import("./storage");

      const seedRoot = createBucketIndex({ id: bucketId, path: "", entries: [] });
      const seedHash = await storeJsonAsBlob(seedRoot, storageRoot);

      const merged = await updateMerkleDag(seedHash, subPath, result.hash, storageRoot, { size: result.size, count: result.count });

      finalBucket = {
        id: bucketId,
        path: "", // Root of namespaced bucket
        description: "Published via Neusnet",
        total_size: merged.size,
        file_count: merged.count,
        index_hash: merged.hash,
      };
    }
  }

  const bucketPointers = [...otherBuckets, finalBucket];

  // 4. SIGN AND COMMIT
  const newManifest = createManifest(domain, bucketPointers, privateKey);
  await Bun.write(manifestPath, canonicalStringify(newManifest));

  return {
    manifestPath,
    hash: result.hash,
    size: result.size,
    count: result.count
  };
}
