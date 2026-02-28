import { existsSync } from "fs";
import { mkdir } from "fs/promises";
import { dirname, join } from "path";
import type { Bucket, BucketIndex, Manifest } from "../types";
import { verifySignature } from "./keys";
import { canonicalStringify } from "./manifest";
import { getPoolPath } from "./storage";

/**
 * Fetches and verifies a remote manifest.
 *
 * @param domain The domain to fetch the manifest from.
 * @param remoteUrl The URL of the remote domain.
 * @param publicKey The public key of the remote domain.
 * @returns The verified manifest.
 */
export async function fetchAndVerifyManifest(
  domain: string,
  remoteUrl: string,
  publicKey?: Uint8Array,
  options: { skipVerify?: boolean } = {}
): Promise<Manifest> {
  const url = `${remoteUrl}/.well-known/neusnet.manifest.json`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to fetch manifest from ${domain}: HTTP ${response.status}`);
  }

  const manifest = (await response.json()) as Manifest;

  if (options.skipVerify) {
    return manifest;
  }

  if (!publicKey) {
    throw new Error(`Verification Required: No public key provided for ${domain}`);
  }

  // Protocol Guardrail: Identity Integrity
  const contentBytes = canonicalStringify(manifest.content);
  const signatureBytes = Buffer.from(manifest.signature, "hex");

  if (!verifySignature(signatureBytes, contentBytes, publicKey)) {
    throw new Error(`Poisoned Manifest Detected: Signature mismatch for ${domain}`);
  }

  return manifest;
}

/**
 * Saves a mirrored manifest to the storage root.
 */
export async function saveMirroredManifest(
  storageRoot: string,
  manifest: Manifest
): Promise<void> {
  const domainDir = join(storageRoot, "mirror", manifest.domain);
  const path = join(domainDir, "neusnet.manifest.json");

  await mkdir(domainDir, { recursive: true });
  await Bun.write(path, JSON.stringify(manifest, null, 2));
}

/**
 * Recursively syncs a bucket from a remote domain to the local storage root.
 *
 * @param bucket The bucket to sync.
 * @param remoteUrl The URL of the remote domain.
 * @param storageRoot The root directory of the local storage.
 * @returns A promise that resolves when the bucket is synced.
 */
export async function syncBucket(
  bucket: Bucket,
  remoteUrl: string,
  storageRoot: string,
): Promise<{ synced: number, total: number }> {
  let stats = { synced: 0, total: 0 };

  await syncIndexNode(bucket.index_hash, remoteUrl, storageRoot, stats);

  return stats;
}

export async function syncIndexNode(
  hash: string,
  remoteUrl: string,
  storageRoot: string,
  stats: { synced: number, total: number }
): Promise<void> {
  const cleanHash = hash.replace("sha256:", "");
  const poolPath = getPoolPath(cleanHash, storageRoot);

  // 1. Ensure the existence of the Index Blob itself (The "Map")
  if (!existsSync(poolPath)) {
    // Helpful log for debugging recursion depth
    console.log(`  🔍 Fetching index: ${cleanHash.substring(0, 8)}...`);
    await downloadBlob(cleanHash, remoteUrl, storageRoot);
  }

  // 2. Parse the Index
  // Protocol Guardrail: Memory Efficiency
  // Scoping the index object tightly so it can be GC'd sooner.
  const entries = await (async () => {
    const index: BucketIndex = await (Bun.file(poolPath).json());
    return index.entries;
  })();

  // 3. Process entries
  for (const entry of entries) {
    stats.total++;
    const entryHash = entry.hash.replace("sha256:", "");
    const entryPath = getPoolPath(entryHash, storageRoot);

    if (entry.type == "directory") {
      // RECURSE: Dig deeper into the tree
      await syncIndexNode(entry.hash, remoteUrl, storageRoot, stats);
    } else {
      // SYNC FILE: Only download if not already present (Deduplication)
      if (!existsSync(entryPath)) {
        console.log(`  ▲ Syncing: ${entry.name}`);
        await downloadBlob(entryHash, remoteUrl, storageRoot);
        stats.synced++;
      }
    }
  }
}

/**
 * Downloads a blob from the remote domain to the local storage root.
 *
 * @param hash The hash of the blob to download.
 * @param remoteUrl The URL of the remote domain.
 * @param storageRoot The root directory of the local storage.
 * @returns A promise that resolves when the blob is downloaded.
 */
async function downloadBlob(
  hash: string,
  remoteUrl: string,
  storageRoot: string,
): Promise<void> {
  const url = `${remoteUrl}/neus/sha256/${hash}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to download blob ${hash}: HTTP ${response.status}`);
  }

  const poolPath = getPoolPath(hash, storageRoot);

  // Guardrail: Ensure parent shard directories exist (sha256/ab/cd/ef/)
  await mkdir(dirname(poolPath), { recursive: true });

  // Protocol Guardrail: Memory Efficiency
  // Using manual streaming loop to ensure zero buffering of large files.
  if (!response.body) {
    throw new Error(`Failed to download blob ${hash}: Empty response body`);
  }
  const writer = Bun.file(poolPath).writer();
  const reader = response.body.getReader();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    writer.write(value);
  }
  writer.end();
}
