import { join } from "path";
import type { Bucket, IngestProgressEvent, PublishResult } from "../types";
import { MANIFEST_FILENAME } from "./constants";
import { ingestObjectWorker } from "./ingest";
import { canonicalStringify, createManifest, loadManifest } from "./manifest";
import { updateMerkleDag } from "./merkle";

/**
 * Core Logic: Publishes a local folder to a Neusnet bucket.
 * Handles Merkle-DAG assembly, deep-merging, and manifest signing.
 *
 * @param objectPath
 * @param objectType
 * @param options - The options for publishing.
 * @returns The result of the publish operation.
 */
export async function publishObject(
  objectPath: string,
  objectType: "file" | "directory",
  options: {
    domain: string;
    privateKey: Uint8Array;
    storageRoot: string;
    bucketId: string;
    virtualPath: string;
    ignoreList: Set<string>;
    onProgress?: (event: IngestProgressEvent) => void;
    bucketPath?: string;
    relativeSubPath?: string;
  }
): Promise<PublishResult> {
  const {
    domain,
    privateKey,
    storageRoot,
    bucketId,
    virtualPath,
    ignoreList,
    onProgress,
    bucketPath = "",
    relativeSubPath = "",
  } = options;

  // 1. PROTOCOL GUARDRAIL: Reserved Buckets
  if (bucketId.toLowerCase() === "mirror") {
    throw new Error(`Protocol Violation: 'mirror' is a reserved bucket name for internal namespacing.`);
  }

  // 2. INGESTION: Discovery and storage phase
  const result = await ingestObjectWorker(
    objectPath,
    objectType,
    bucketId,
    storageRoot,
    virtualPath,
    ignoreList,
    { onProgress }
  );

  // 2. LOAD MANIFEST
  const manifestPath = join(storageRoot, MANIFEST_FILENAME);
  const oldManifest = await loadManifest(manifestPath, domain);

  // 3. MERGE LOGIC: Determine how this content fits into the bucket
  const existingBucket = oldManifest?.content.buckets.find(b => b.id === bucketId);
  const otherBuckets = oldManifest?.content.buckets.filter(b => b.id !== bucketId) || [];

  let finalBucket: Bucket;

  if (existingBucket) {
    if (relativeSubPath === "" || relativeSubPath === "/") {
      finalBucket = {
        ...existingBucket,
        total_size: result.size,
        file_count: result.count,
        index_hash: result.hash,
        updated: new Date().toISOString()
      };
    } else {
      const merged = await updateMerkleDag(
        existingBucket.index_hash,
        relativeSubPath,
        result.hash,
        storageRoot,
        { size: result.size, count: result.count }
      );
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
    if (relativeSubPath === "" || relativeSubPath === "/") {
      finalBucket = {
        id: bucketId,
        path: bucketPath,
        description: "Published via Neusnet CLI",
        total_size: result.size,
        file_count: result.count,
        index_hash: result.hash,
      };
    } else {
      // Noise-Free Auto-Wrap: Build from vacuum without physical seed
      const merged = await updateMerkleDag(null, relativeSubPath, result.hash, storageRoot,
        { size: result.size, count: result.count },
        { bucketId, path: bucketPath }
      );

      finalBucket = {
        id: bucketId,
        path: bucketPath,
        description: "Published via Neusnet CLI",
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

