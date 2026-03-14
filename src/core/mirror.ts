import { existsSync } from "fs";
import { mkdir } from "fs/promises";
import { dirname, join } from "path";
import type { Bucket, BucketIndex, DirectoryEntry, Manifest } from "../types";
import { sanitizeHash } from "./hash";
import { verifySignature } from "./keys";
import { Logger } from "./logger";
import { canonicalStringify } from "./manifest";
import { getPoolPath, loadBucketIndex } from "./storage";
import { yieldEvery, yieldEverySize } from "./utils/yield";

const log = new Logger("mirror");

import { MANIFEST_PATH } from "./constants";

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
  const url = `${remoteUrl}${MANIFEST_PATH}`;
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
    throw new Error(`☠️  Poisoned Manifest Detected: Signature mismatch for ${domain}`);
  }

  return manifest;
}

/**
 * Saves a mirrored manifest to the storage root.
 *
 * @param storageRoot The root directory of the local storage.
 * @param manifest The manifest to save.
 * @returns A promise that resolves when the manifest is saved.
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

import { GarbageCollector, collectOrphanCandidates } from "./gc";
import { loadManifest } from "./manifest";

/**
 * Removes all persistent mirrored data for a domain.
 * This includes the manifest and the virtual tree projection.
 *
 * @param domain The domain to remove mirrored data for.
 * @param storageRoot The root directory of the local storage.
 * @returns A promise that resolves when the data is removed.
 */
export async function removeMirroredData(
  domain: string,
  storageRoot: string
): Promise<void> {
  const domainDir = join(storageRoot, "mirror", domain);
  const manifestPath = join(domainDir, "neusnet.manifest.json");

  // Proactive GC Seeding
  if (existsSync(manifestPath)) {
    try {
      const manifest = await loadManifest(manifestPath, domain);
      if (manifest) {
        const gc = new GarbageCollector(storageRoot);
        const allCandidates = [];

        for (const bucket of manifest.content.buckets) {
          const candidates = await collectOrphanCandidates(bucket.index_hash, storageRoot, `Mirror:${domain}/${bucket.id}`);
          allCandidates.push(...candidates);
        }

        if (allCandidates.length > 0) {
          await gc.registerCandidates(allCandidates);
        }
      }
    } catch (e) {
      log.warn(`Could not seed GC ledger during unmirror: ${(e as Error).message}`);
    }
  }

  const { rm } = await import("fs/promises");

  if (existsSync(domainDir)) {
    await rm(domainDir, { recursive: true, force: true });
  }
}

/**
 * Resolves a virtual path within a bucket to its corresponding index hash.
 * This navigates the Merkle tree of Shard Indices.
 *
 * @param rootHash The root hash of the bucket.
 * @param targetPath The virtual path to resolve.
 * @param remoteUrl The URL of the remote domain.
 * @param storageRoot The root directory of the local storage.
 * @returns The index hash corresponding to the virtual path.
 */
export async function resolvePathToHash(
  rootHash: string,
  targetPath: string,
  remoteUrl: string,
  storageRoot: string
): Promise<string> {
  const parts = targetPath.split('/').filter(p => p !== '');
  let currentHash = rootHash;

  for (const part of parts) {
    const cleanHash = currentHash.replace("sha256:", "");
    const poolPath = getPoolPath(cleanHash, storageRoot);

    // Ensure index blob exists for inspection
    if (!existsSync(poolPath)) {
      await downloadBlob(cleanHash, remoteUrl, storageRoot);
    }

    const indexFile = Bun.file(poolPath);
    const index = await loadBucketIndex(cleanHash, storageRoot);
    const entry = index.entries.find(e => e.name === part);

    if (!entry) {
      throw new Error(`Protocol Violation: Path component '${part}' not found in index ${currentHash}`);
    }

    currentHash = entry.hash;
  }

  return currentHash;
}

/**
 * Resolves a virtual path within a bucket to its corresponding DirectoryEntry.
 *
 * @param rootHash The root hash of the bucket.
 * @param targetPath The virtual path to resolve.
 * @param storageRoot The root directory of the local storage.
 * @returns The DirectoryEntry corresponding to the virtual path, or null if not found.
 */
export async function resolvePathToEntry(
  rootHash: string,
  targetPath: string,
  storageRoot: string
): Promise<DirectoryEntry | null> {
  const parts = targetPath.split('/').filter(p => p !== '');
  if (parts.length === 0) return null;

  let currentHash = rootHash;
  let lastEntry: DirectoryEntry | null = null;

  for (const part of parts) {
    const index = await loadBucketIndex(currentHash, storageRoot);
    const entry = index.entries.find(e => e.name === part);

    if (!entry) return null;

    lastEntry = entry;
    currentHash = entry.hash;
  }

  return lastEntry;
}

/**
 * Syncs a bucket iteratively (Queue-based) to ensure O(1) memory usage
 * regardless of directory depth.
 *
 * @param bucket The bucket to sync.
 * @param remoteUrl The URL of the remote domain.
 * @param storageRoot The root directory of the local storage.
 * @param options Additional sync options (e.g., targetPath for partial sync).
 * @returns A promise that resolves when the bucket is synced.
 */
export async function syncBucket(
  bucket: Bucket,
  remoteUrl: string,
  storageRoot: string,
  options: { targetPath?: string } = {}
): Promise<{ synced: number, total: number, resolvedHash: string }> {
  let stats = { synced: 0, total: 0 };

  // 1. Resolve starting hash (Bucket Root or Sub-Path)
  let startHash = bucket.index_hash;
  if (options.targetPath) {
    log.info(`🧭 Navigating to: ${options.targetPath}`);
    startHash = await resolvePathToHash(bucket.index_hash, options.targetPath, remoteUrl, storageRoot);
  }

  const queue: string[] = [startHash];

  while (queue.length > 0) {
    const currentHash = queue.shift()!;
    const cleanHash = sanitizeHash(currentHash);
    const poolPath = getPoolPath(cleanHash, storageRoot);

    // 1. Ensure the index exists
    if (!existsSync(poolPath)) {
      await downloadBlob(cleanHash, remoteUrl, storageRoot);
    }

    // 2. Load the index
    let index: BucketIndex;

    try {
      index = await loadBucketIndex(cleanHash, storageRoot);
    } catch (e) {
      // If it fails to load as a protocol index, skip (it might be a file blob)
      continue;
    }

    // 3. Process entries
    let entryCount = 0;
    for (const entry of index.entries) {
      entryCount++;
      // Yield to event loop periodically via utility
      await yieldEvery(entryCount);

      stats.total++;
      if (entry.type === "directory") {
        queue.push(entry.hash);
      } else {
        const entryHash = sanitizeHash(entry.hash);
        const entryPath = getPoolPath(entryHash, storageRoot);

        // Download blob if missing
        // This is what allows the delta sync of buckets
        // If the server publishes a new version of a file, the blob hash changes
        // and the file will be downloaded otherwise it will be skipped
        if (!existsSync(entryPath)) {
          log.info(`▲ Syncing: ${entry.name}`);
          await downloadBlob(entryHash, remoteUrl, storageRoot);
          stats.synced++;
        }
      }
    }
  }

  return { ...stats, resolvedHash: startHash };
}

/**
 * Downloads a blob from the remote domain to the local storage root.
 *
 * @param hash The hash of the blob to download.
 * @param remoteUrl The URL of the remote domain.
 * @param storageRoot The root directory of the local storage.
 * @returns A promise that resolves when the blob is downloaded.
 */
export async function downloadBlob(
  hash: string,
  remoteUrl: string,
  storageRoot: string,
): Promise<void> {
  const url = `${remoteUrl}/neus/sha256/${hash}`;
  const poolPath = getPoolPath(hash, storageRoot);

  // Guardrail: Ensure parent shard directories exist (sha256/ab/cd/ef/)
  await mkdir(dirname(poolPath), { recursive: true });

  const maxRetries = 3;
  let attempt = 0;
  const { createWriteStream } = await import("fs");

  while (attempt < maxRetries) {
    attempt++;
    let downloadedSize = 0;
    if (existsSync(poolPath)) {
      downloadedSize = Bun.file(poolPath).size;
    }

    try {
      const headers: Record<string, string> = {};
      if (downloadedSize > 0) {
        headers["Range"] = `bytes=${downloadedSize}-`;
        log.info(`Resuming ${hash} from byte ${downloadedSize}`);
      }

      const response = await fetch(url, { headers });

      if (!response.ok && response.status !== 206) {
        throw new Error(`Failed to download blob ${hash}: HTTP ${response.status}`);
      }

      const append = response.status === 206;
      if (!append && downloadedSize > 0) {
        downloadedSize = 0; // Server didn't honor Range, restart
      }

      if (!response.body) throw new Error(`Blob ${hash} has no content body`);

      // HARDENED I/O: Manual Chunked Flushing
      const writer = createWriteStream(poolPath, { flags: append ? "a" : "w" });
      let currentDownloaded = 0;
      let lastYieldSize = 0;

      for await (const chunk of response.body) {
        if (!writer.write(chunk)) {
          await new Promise(r => writer.once('drain', r));
        }
        currentDownloaded += chunk.length;

        // STREAMING CONTROL: Standard protocol relief via utility
        const nextYieldSize = await yieldEverySize(currentDownloaded, lastYieldSize);
        if (nextYieldSize !== lastYieldSize) {
          lastYieldSize = nextYieldSize;
        }
      }
      writer.end();
      await new Promise(resolve => writer.on("finish", resolve));

      // Hint GC to clean up the stream objects immediately
      Bun.gc(false);
      return; // Success!
    } catch (err: any) {
      if (attempt >= maxRetries) {
        throw err;
      }
      log.warn(`Retry ${attempt}/${maxRetries} for ${hash}: ${err.message}`);
      await new Promise(res => setTimeout(res, 50 * attempt));
    }
  }
}
