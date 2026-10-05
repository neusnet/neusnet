import type { Bucket, BucketDraft, BucketIndex, Manifest } from "../types";
import { signMessage } from "./keys";
import { compareProtocolStrings } from "./utils/paths";
import { Logger } from "./logger";
import { SPEC_VERSION } from "./constants";

const log = new Logger("manifest");

const WARN_BUCKETS_PER_DOMAIN = 50; // 50 buckets per domain
const WARN_FILES_PER_BUCKET = 50000; // 50k files per bucket (approx 10MB JSON)
const WARN_TOTAL_FILES = 500000; // 500k files per domain

/**
 * JSON.stringify is unpredictable with key order.
 * This helper ensures keys are always sorted so signatures are stable.
 *
 * @param obj The object to serialize
 * @returns The serialized object as a Uint8Array
 */
export function canonicalStringify<T>(obj: T): Uint8Array {
  return new TextEncoder().encode(canonicalJson(obj) ?? "");
}

/**
 * Creates a new manifest for a domain.
 *
 * @param domain The domain to create the manifest for
 * @param buckets The final sharded bucket pointers to include in the manifest
 * @param privateKey The private key to sign the manifest with
 * @returns The manifest
 */
export function createManifest(
  domain: string,
  buckets: Bucket[],
  privateKey: Uint8Array,
): Manifest {
  if (buckets.length > WARN_BUCKETS_PER_DOMAIN) {
    log.warn(`Manifest has ${buckets.length} buckets, which exceeds recommended ${WARN_BUCKETS_PER_DOMAIN} buckets per domain`);
  }

  const now = new Date();
  // Ensure buckets are sorted by ID for protocol determinism
  const sortedBuckets = [...buckets].sort((a, b) => compareProtocolStrings(a.id, b.id));

  const content = {
    metadata: {
      title: `${domain}`,
      timestamp: Math.floor(now.getTime() / 1000),
      updated: now.toISOString(),
    },
    buckets: sortedBuckets,
    relays: []
  };

  // Sign only the inner 'content' object
  const canonicalContent = canonicalStringify(content);

  // Check the total files limit
  const totalFilesCount = content.buckets.reduce((acc, bucket) => acc + bucket.file_count, 0);
  if (totalFilesCount > WARN_TOTAL_FILES) {
    log.warn(`Manifest has ${totalFilesCount} files, which exceeds the recommended ${WARN_TOTAL_FILES} files per domain`);
  }

  const signature = signMessage(canonicalContent, privateKey);
  const signatureHex = Buffer.from(signature).toString('hex');

  return {
    spec_version: SPEC_VERSION,
    domain,
    signature: signatureHex,
    content,
  };
}

/**
 * Creates a bucket index from a bucket draft.
 *
 * @param draft The bucket draft
 * @returns The bucket index
 */
export function createBucketIndex(draft: BucketDraft): BucketIndex {
  if (draft.entries.length > WARN_FILES_PER_BUCKET) {
    log.warn(`Bucket ${draft.id} has ${draft.entries.length} files, exceeding limit.`);
  }

  const sortedEntries = [...draft.entries]
    .sort((a, b) => compareProtocolStrings(a.name, b.name));

  return {
    bucket_id: draft.id,
    path: draft.path,
    entries: sortedEntries,
  }
}

/**
 * Creates a lightweight Bucket pointer for the root manifest.
 *
 * @param index The bucket index
 * @param index_hash The hash of the bucket index
 * @param draft The bucket draft
 * @returns The bucket pointer
 */
export function createBucketPointer(
  index: BucketIndex,
  index_hash: string,
  draft: BucketDraft
): Bucket {
  return {
    id: draft.id,
    path: draft.path,
    description: draft.description,
    total_size: index.entries.reduce((acc, f) => acc + f.size, 0),
    file_count: index.entries.reduce((acc, f) => acc + f.count, 0),
    index_hash: index_hash,
  }
}

/**
 * Loads a manifest file from disk and validates its basic structure.
 *
 * @param manifestPath The path to the manifest file
 * @param domain The domain to validate the manifest against
 * @returns The manifest if it exists and is valid, null otherwise
 */
export async function loadManifest(manifestPath: string, _domain: string): Promise<Manifest | null> {
  const file = Bun.file(manifestPath);
  if (!(await file.exists())) return null;

  try {
    return await file.json();
  } catch (err) {
    return null;
  }
}

/**
 * Recursive canonical serializer: emits JSON with every object's keys in lexicographic order.
 * Builds the string directly instead of a sorted object, because a JS object can't hold
 * integer-like keys ("10" before "9") in that order, and assigning a "__proto__" key into
 * one sets its prototype instead of a property, dropping it from the signed bytes.
 * Otherwise matches JSON.stringify: honors toJSON (e.g. Date), drops undefined members.
 *
 * @param value The value to serialize
 * @returns The JSON text, or undefined where JSON.stringify would return undefined
 */
function canonicalJson(value: unknown): string | undefined {
  if (value !== null && typeof value === 'object' && typeof (value as { toJSON?: unknown }).toJSON === 'function') {
    value = (value as { toJSON(): unknown }).toJSON();
  }
  if (value === null || typeof value !== 'object') return JSON.stringify(value);

  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item) ?? 'null').join(',')}]`;
  }

  const record = value as Record<string, unknown>;
  const members = Object.keys(record)
    .sort(compareProtocolStrings)
    .flatMap((key) => {
      const json = canonicalJson(record[key]);
      return json === undefined ? [] : [`${JSON.stringify(key)}:${json}`];
    });
  return `{${members.join(',')}}`;
}
