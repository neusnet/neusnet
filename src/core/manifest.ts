import type { Bucket, BucketDraft, Manifest } from "../types";
import { calculateMerkleRoot } from "./hash";
import { signMessage } from "./keys";

const WARN_FILES_PER_BUCKET = 5000;
const WARN_BUCKETS_PER_DOMAIN = 20;
const WARN_TOTAL_FILES = 20000;
const MAX_MANIFEST_SIZE_MB = 10;

/**
 * JSON.stringify is unpredictable with key order.
 * This helper ensures keys are always sorted so signatures are stable.
 */
export function canonicalStringify(obj: any): string {
  return JSON.stringify(sortObject(obj));
}

/**
 * Creates a new manifest for a domain.
 * @param domain The domain to create the manifest for
 * @param buckets The buckets to include in the manifest
 * @param privateKeyHex The private key to sign the manifest with
 * @returns The manifest
 */
export function createManifest(
  domain: string,
  buckets: BucketDraft[],
  privateKeyHex: string,
): Manifest {
  if (buckets.length > WARN_BUCKETS_PER_DOMAIN) {
    console.warn(`Manifest has ${buckets.length} buckets, which exceeds recommended ${WARN_BUCKETS_PER_DOMAIN} buckets per domain`);
  }

  const now = new Date();
  const content = {
    metadata: {
      title: `${domain}`,
      timestamp: Math.floor(now.getTime() / 1000),
      updated: now.toISOString(),
    },
    buckets: buckets
      .map(createBucket)
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    relays: []
  };

  // Sign only the inner 'content' object
  const canonicalContent = canonicalStringify(content);
  // Check the manifest size limit
  const manifestSizeMB = Buffer.byteLength(canonicalContent) / (1024 ** 2);
  if (manifestSizeMB > MAX_MANIFEST_SIZE_MB) {
    console.warn(`Manifest size exceeds recommended ${MAX_MANIFEST_SIZE_MB}MB limit`);
  }
  // Check the total files limit
  const totalFilesCount = content.buckets.reduce((acc, bucket) => acc + bucket.fileCount, 0);
  if (totalFilesCount > WARN_TOTAL_FILES) {
    console.warn(`Manifest has ${totalFilesCount} files, which exceeds the recommended ${WARN_TOTAL_FILES} files per domain`);
  }

  const signature = signMessage(canonicalContent, privateKeyHex);

  return {
    spec_version: "1.0",
    domain,
    signature,
    content,
  };
}

/**
 * Creates a new bucket from a bucket draft.
 * @param bucket The bucket draft to create the bucket from
 * @returns The bucket
 */
export function createBucket(bucket: BucketDraft): Bucket {
  if (bucket.files.length > WARN_FILES_PER_BUCKET) {
    console.warn(`Bucket has ${bucket.files.length} files, which exceeds recommended ${WARN_FILES_PER_BUCKET} files per bucket`);
  }

  // Sanitize and soft files deterministically (ASCII/Byte order)
  const sortedFiles = [...bucket.files]
    .map(file => ({
      ...file,
      path: file.path.startsWith('/') ? file.path.slice(1) : file.path
    }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  return {
    ...bucket,
    files: sortedFiles,
    totalSize: sortedFiles.reduce((acc, f) => acc + f.size, 0),
    fileCount: sortedFiles.length,
    rootHash: calculateMerkleRoot(sortedFiles.map(file => file.hash))
  };
}

/**
 * This is a proper recursive canonical sorter.
 * It ensures that every object at every level has its keys sorted alphabetically.
 * @param obj The object to sort
 * @returns The sorted object
 */
function sortObject(obj: any): any {
  // 1. If it's not an object or is null, return as is
  if (obj === null || typeof obj !== 'object') return obj;

  // 2. If it's an array, sort its elements (if they are objects)
  if (Array.isArray(obj)) return obj.map(sortObject);

  // 3. Sort the keys and build a new object
  return Object.keys(obj)
    .sort()
    .reduce((acc: any, key) => {
      acc[key] = sortObject(obj[key]);
      return acc;
    }, {});
}