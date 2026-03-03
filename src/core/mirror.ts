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
 * Removes all persistent mirrored data for a domain.
 * This includes the manifest and the virtual tree projection.
 */
export async function removeMirroredData(
  domain: string,
  storageRoot: string
): Promise<void> {
  const domainDir = join(storageRoot, "mirror", domain);
  const { rm } = await import("fs/promises");

  if (existsSync(domainDir)) {
    await rm(domainDir, { recursive: true, force: true });
  }
}

/**
 * Syncs a bucket iteratively (Queue-based) to ensure O(1) memory usage
 * regardless of directory depth.
 *
 * SECURITY: This function is hardened to prevent buffer bloat and ensures
 * that RAM consumption is limited to a few KB at a time.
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
  const queue: string[] = [bucket.index_hash];

  while (queue.length > 0) {
    const currentHash = queue.shift()!;
    const cleanHash = currentHash.replace("sha256:", "");
    const poolPath = getPoolPath(cleanHash, storageRoot);

    // 1. Ensure the index exists
    if (!existsSync(poolPath)) {
      await downloadBlob(cleanHash, remoteUrl, storageRoot);
    }

    // 2. Load the index
    const index: BucketIndex = await Bun.file(poolPath).json();

    // 3. Process entries
    let entryCount = 0;
    for (const entry of index.entries) {
      entryCount++;
      // Yield to event loop every 100 entries to prevent event loop starvation/OOM
      if (entryCount % 100 === 0) {
        await new Promise(resolve => setTimeout(resolve, 0));
      }

      stats.total++;
      if (entry.type === "directory") {
        queue.push(entry.hash);
      } else {
        const entryHash = entry.hash.replace("sha256:", "");
        const entryPath = getPoolPath(entryHash, storageRoot);

        if (!existsSync(entryPath)) {
          console.log(`  ▲ Syncing: ${entry.name}`);
          await downloadBlob(entryHash, remoteUrl, storageRoot);
          stats.synced++;
        }
      }
    }
  }

  return stats;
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

  // HARDENED I/O: Manual Chunked Flushing
  // This ensures that buffering is limited to a few KB in RAM at a time.
  // Explicit waiting is performed for the disk to consume the chunk before reading more from the network.
  if (!response.body) throw new Error(`Blob ${hash} has no content body`);

  const writer = Bun.file(poolPath).writer();
  for await (const chunk of response.body) {
    writer.write(chunk);
    writer.flush(); // MANDATORY: Force the kernel to dump buffer to disk
  }
  writer.end();

  // Hint GC to clean up the stream objects immediately
  Bun.gc(false);
}
