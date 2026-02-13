import type { Bucket, BucketDraft, FileMetadata, Manifest } from "../types";
import { signMessage } from "./keys";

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

  // 1. Sign only the inner 'content' object
  const canonicalContent = canonicalStringify(content);
  const signature = signMessage(canonicalContent, privateKeyHex);

  return {
    version: "1.0",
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
    rootHash: "sha256:...", // TODO: computeMerkleRoot(sortedFiles)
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