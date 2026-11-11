import { existsSync } from "fs";
import { mkdir, unlink } from "fs/promises";
import { join } from "path";
import type { Bucket, DirectoryEntry, DownloadProgress, Manifest } from "../types";
import { verifySignature } from "./keys";
import { Logger } from "./logger";
import { canonicalStringify } from "./manifest";
import { getPoolPath, loadBucketIndex, moveIntoPool } from "./storage";
import { canonicalDomain } from "./utils/id";
import { yieldEvery } from "./utils/yield";

const log = new Logger("mirror");

import { BLOB_HASH_PLACEHOLDER, MANIFEST_FILENAME, NODE_DESCRIPTOR_PATH, manifestRelayPath } from "./constants";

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
  // The relay accepts only the canonical form (lowercase A-label, no trailing dot).
  const canonical = canonicalDomain(domain);
  if (!canonical) throw new Error(`Invalid domain: ${domain}`);
  domain = canonical;

  // Ask for the requested domain's manifest by name, so a mirror can relay it.
  const response = await fetch(`${remoteUrl}${manifestRelayPath(domain)}`);

  if (response.status === 404) {
    throw new Error(`Failed to fetch manifest from ${domain}: peer does not carry ${domain}`);
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch manifest from ${domain}: HTTP ${response.status}`);
  }

  const manifest = (await response.json()) as Manifest;

  // `domain` sits outside the signed `content` block, so pin it to the requested
  // domain. Enforced even with skipVerify: callers build storage paths from it.
  if (manifest.domain !== domain) {
    throw new Error(`Domain mismatch: requested ${domain}, manifest claims ${manifest.domain}`);
  }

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
  const path = join(domainDir, MANIFEST_FILENAME);

  await mkdir(domainDir, { recursive: true });
  await Bun.write(path, JSON.stringify(manifest, null, 2));
}

import { GarbageCollector, collectOrphanCandidates } from "./gc";
import { calculateFileHash, sanitizeHash } from "./hash";
import { loadManifest } from "./manifest";
import { ensureDirectory } from "./utils/files";
import { getCanonicalPath, joinProtocolPaths } from "./utils/paths";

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
  const manifestPath = join(domainDir, MANIFEST_FILENAME);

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

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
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

    // Only the last component may be a file; the next loop would read it as an index.
    if (i < parts.length - 1 && entry.type !== "directory") {
      throw new Error(`Protocol Violation: Path component '${part}' is a file, not a directory`);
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

  for (let i = 0; i < parts.length; i++) {
    const index = await loadBucketIndex(currentHash, storageRoot);
    const entry = index.entries.find(e => e.name === parts[i]);

    if (!entry) return null;
    // A file can only end the path; loading it as an index reads the whole blob.
    if (i < parts.length - 1 && entry.type !== "directory") return null;

    lastEntry = entry;
    currentHash = entry.hash;
  }

  return lastEntry;
}

/**
 * Syncs a bucket iteratively (Queue-based) to ensure O(1) memory usage
 * regardless of directory depth.
 *
 * @param domain The domain to sync.
 * @param bucket The bucket to sync.
 * @param remoteUrls The peer URLs to fetch blobs from, tried in order.
 * @param storageRoot The root directory of the local storage.
 * @param options Additional sync options (e.g., targetPath for partial sync).
 * @returns A promise that resolves when the bucket is synced.
 */
export async function syncBucket(
  domain: string,
  bucket: Bucket,
  remoteUrls: string[],
  storageRoot: string,
  options: {
    onProgress?: (progress: DownloadProgress & { hash: string }, totalBytesDone: number) => void,
    targetPath?: string
  } = {}
): Promise<{ synced: number, total: number, bytes: number }> {
  const bucketName = bucket.id;
  const stats = { synced: 0, total: 0, bytes: 0 };
  const peers = new PeerList(remoteUrls);

  // 1. Recursive Traversal starting from bucket.index_hash
  const queue: { hash: string; path: string }[] = [{ hash: bucket.index_hash, path: "" }];
  const targetPrefix = options.targetPath ? getCanonicalPath(options.targetPath) : "";

  while (queue.length > 0) {
    const { hash, path } = queue.shift()!;

    // 1. Ensure the index blob is downloaded locally
    if (!existsSync(getPoolPath(hash, storageRoot))) {
      await downloadFromPeers(hash, peers, storageRoot);
    }

    // 2. Load the index locally
    const index = await loadBucketIndex(hash, storageRoot);

    for (const entry of index.entries) {
      const entryPath = joinProtocolPaths(path, entry.name);
      const canonicalEntryPath = getCanonicalPath(entryPath);

      // If targetPath is set, skip entries outside of it
      if (targetPrefix &&
        !canonicalEntryPath.startsWith(targetPrefix) &&
        !targetPrefix.startsWith(canonicalEntryPath)) {
        continue;
      }

      stats.total++;
      if (entry.type === "directory") {
        queue.push({ hash: entry.hash, path: entryPath });
      } else {
        if (!existsSync(getPoolPath(entry.hash, storageRoot))) {
          await downloadFromPeers(entry.hash, peers, storageRoot, {
            onProgress: (p) => options.onProgress?.({ ...p, hash: sanitizeHash(entry.hash) }, stats.bytes)
          });
          stats.synced++;
          stats.bytes += entry.size;
        }
      }

      // Yield to prevent event loop blocking
      await yieldEvery(stats.total);
    }
  }

  log.info(`Sync for ${domain}/${bucketName} completed.`);
  return stats;
}

/**
 * The ordered peers of one sync run. A peer that fails to connect or sends
 * bytes that don't match their hash is marked dead for the rest of the run,
 * so later blobs don't pay its retry backoff again.
 */
export class PeerList {
  private readonly dead = new Set<string>();

  constructor(private readonly urls: string[]) {}

  alive(): string[] {
    return this.urls.filter(url => !this.dead.has(url));
  }

  /**
   * Two attempts while another peer can take over (the second covers a 416 restart),
   * the full retry budget for the last one.
   */
  retriesFor(url: string): number | undefined {
    const alive = this.alive();
    return alive.indexOf(url) < alive.length - 1 ? 2 : undefined;
  }

  /** An HTTP error only means this peer lacks this blob; anything else (connection, hash mismatch) kills it. */
  report(url: string, err: unknown): void {
    const message = err instanceof Error ? err.message : String(err);
    log.warn(`Peer ${url} failed: ${message}`);
    if (!message.startsWith("Download failed: HTTP")) {
      this.dead.add(url);
    }
  }
}

/**
 * Downloads a blob from the first peer that can provide it.
 *
 * @param hash The hash of the blob to download.
 * @param peers The peers of this sync run.
 * @param storageRoot The root directory of the local storage.
 * @returns A promise that resolves when the blob is in the pool.
 */
export async function downloadFromPeers(
  hash: string,
  peers: PeerList,
  storageRoot: string,
  options: { onProgress?: (progress: DownloadProgress) => void } = {}
): Promise<void> {
  const errors: string[] = [];
  for (const peer of peers.alive()) {
    try {
      // The tmp file is named by hash, so a partial download from a failed peer
      // resumes from the next one; the final hash check covers the whole file.
      return await downloadBlob(hash, peer, storageRoot, { ...options, maxRetries: peers.retriesFor(peer) });
    } catch (err) {
      peers.report(peer, err);
      errors.push(`${peer}: ${(err as Error).message}`);
    }
  }
  throw new Error(`No peer could provide ${sanitizeHash(hash)}${errors.length ? ` (${errors.join("; ")})` : ""}`);
}

// A peer's blob location rarely changes; a few minutes keeps a long-lived daemon from holding a stale one
const BLOB_TEMPLATE_TTL_MS = 5 * 60 * 1000;
const blobTemplateCache = new Map<string, { template: string; expires: number }>();

/** Forgets every cached node descriptor (tests). */
export function clearBlobTemplateCache(): void {
  blobTemplateCache.clear();
}

/**
 * Asks a peer where its blobs are. The node descriptor is required: the protocol
 * fixes no blob path, so there is no default to fall back on. Failures aren't cached.
 *
 * @param peerOrigin The origin of the peer (scheme, host and port).
 * @returns The peer's blob URL template, containing `{hash}`.
 */
export async function resolveBlobTemplate(peerOrigin: string): Promise<string> {
  const cached = blobTemplateCache.get(peerOrigin);
  if (cached && cached.expires > Date.now()) return cached.template;

  const response = await fetch(`${peerOrigin}${NODE_DESCRIPTOR_PATH}`);
  if (!response.ok) {
    throw new Error(`Peer has no node descriptor (HTTP ${response.status})`);
  }

  let blobs: unknown;
  try {
    blobs = ((await response.json()) as { blobs?: unknown }).blobs;
  } catch {
    throw new Error("Peer has no node descriptor (invalid JSON)");
  }
  if (typeof blobs !== "string" || blobs.split(BLOB_HASH_PLACEHOLDER).length !== 2) {
    throw new Error(`Peer has no node descriptor (blobs must contain one ${BLOB_HASH_PLACEHOLDER})`);
  }

  blobTemplateCache.set(peerOrigin, { template: blobs, expires: Date.now() + BLOB_TEMPLATE_TTL_MS });
  return blobs;
}

/**
 * Expands a peer's blob template for one hash. The template may be a path on
 * the peer or an absolute URL (a CDN): blobs are verified by hash, so another host needs no trust.
 *
 * @throws If the result isn't http(s): a peer's descriptor is untrusted input.
 */
export function blobUrl(template: string, peerOrigin: string, cleanHash: string): string {
  const url = new URL(template.replace(BLOB_HASH_PLACEHOLDER, cleanHash), peerOrigin);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`Peer announced a non-http blob location: ${url.protocol}`);
  }
  return url.href;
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
  options: {
    onProgress?: (progress: DownloadProgress) => void,
    maxRetries?: number
  } = {}
) {
  const cleanHash = sanitizeHash(hash);
  const peerOrigin = new URL(remoteUrl).origin;
  const url = blobUrl(await resolveBlobTemplate(peerOrigin), peerOrigin, cleanHash);
  const poolPath = getPoolPath(hash, storageRoot);
  // Named by hash, not a UUID, so an interrupted download resumes across retries and runs
  const tmpPath = join(storageRoot, "tmp", `download-${cleanHash}`);
  const maxRetries = options.maxRetries || 5;

  await ensureDirectory(tmpPath);

  let attempt = 0;
  while (attempt < maxRetries) {
    attempt++;
    let result: "success" | "retry-from-zero";
    try {
      result = await performDownloadAttempt(url, tmpPath, options.onProgress);
    } catch (err: any) {
      if (attempt >= maxRetries) throw err;

      const errorMessage = err instanceof Error ? err.message : String(err);
      log.warn(`Retry ${attempt}/${maxRetries} for ${hash}: ${errorMessage}`);

      // Exponential backoff
      await new Promise(res => setTimeout(res, Math.pow(2, attempt) * 100));
      continue;
    }

    // Outside the try on purpose: a hash mismatch is not retried, the peer would send the same bytes
    if (result === "success") return commitDownload(tmpPath, poolPath, cleanHash);

    log.warn(`⚠️  Retrying ${hash} from zero...`);
  }
}

/**
 * Verifies a finished download against its expected hash and moves it into the pool.
 * On mismatch the tmp file is discarded, so nothing unverified ever reaches the pool.
 *
 * @param tmpPath The fully downloaded tmp file.
 * @param poolPath The destination pool path.
 * @param expectedHash The raw hex hash the blob was requested by.
 */
async function commitDownload(tmpPath: string, poolPath: string, expectedHash: string): Promise<void> {
  const actualHash = await calculateFileHash(tmpPath);
  if (actualHash !== expectedHash) {
    await unlink(tmpPath);
    throw new Error(`Merkle Integrity Violation: Expected ${expectedHash}, got ${actualHash}`);
  }

  await moveIntoPool(tmpPath, poolPath);
}

/**
 * Performs a single download attempt.
 *
 * @param url
 * @param hash
 * @param poolPath
 * @param options
 * @returns
 */
async function performDownloadAttempt(
  url: string,
  path: string,
  onProgress?: (progress: DownloadProgress) => void
): Promise<"success" | "retry-from-zero"> {
  let existingSize = existsSync(path) ? Bun.file(path).size : 0;
  const headers: Record<string, string> = {};

  if (existingSize > 0) {
    headers["Range"] = `bytes=${existingSize}-`;
  }

  const response = await fetch(url, { headers });

  // Handle Range Not Satisfiable by signaling a reset
  if (response.status === 416) {
    const { unlinkSync } = await import("node:fs");
    unlinkSync(path);
    return "retry-from-zero";
  }

  if (!response.ok && response.status !== 206) {
    throw new Error(`Download failed: HTTP ${response.status}`);
  }

  const totalSize = resolveRemoteSize(response, existingSize);
  await streamToFile(response, path, {
    append: response.status === 206,
    existingSize,
    totalSize,
    onProgress
  });

  return "success";
}

/**
 * Resolves the total size of a blob from a response, handling partial content.
 *
 * @param response The response to resolve the size from.
 * @param existingSize The existing size of the blob.
 * @returns The total size of the blob.
 */
function resolveRemoteSize(response: Response, existingSize: number): number {
  const contentRange = response.headers.get("Content-Range");
  const contentLength = parseInt(response.headers.get("Content-Length") || "0", 10);

  // If the server responded with 206, the content-length is only the NEW chunk
  if (response.status === 206 && contentRange) {
    const totalMatch = contentRange.match(/\/(\d+)$/);
    return totalMatch ? parseInt(totalMatch[1]!, 10) : (contentLength + existingSize);
  }

  // Otherwise, if it's a full 200, content-length is the total size
  return contentLength;
}

/**
 * Streams a response body to a file, handling partial content and progress reporting.
 *
 * @param response The response to stream.
 * @param path The path to write the file to.
 * @param options Options for streaming.
 * @returns A promise that resolves when the file is streamed.
 */
async function streamToFile(
  response: Response,
  path: string,
  options: {
    append: boolean,
    existingSize: number,
    totalSize: number,
    onProgress?: (progress: DownloadProgress) => void
  }
): Promise<void> {
  const { open } = await import("node:fs/promises");

  // Use a direct file-descriptor to ensure perfect backpressure
  // Node's createWriteStream polyfills in Bun can buffer uncontrollably on fast gigabit fetches
  const fd = await open(path, options.append ? "a" : "w");
  const reader = response.body?.getReader();

  if (!reader) {
    await fd.close();
    throw new Error("Response body is not readable");
  }

  let transferredInSession = 0;
  let lastUpdateAt = 0;
  let lastYieldTotal = 0;
  const { yieldEverySize } = await import("./utils/yield");

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      // fd.write halts the loop until the bits are securely on disk
      await fd.write(value);

      transferredInSession += value.length;

      // Prevent Microtask Starvation on gigabit links (forces GC to sweep Uint8Arrays)
      lastYieldTotal = await yieldEverySize(transferredInSession, lastYieldTotal, 10 * 1024 * 1024); // Yield every 10MB
      const now = Date.now();

      // Update at most every 100ms, but ALWAYS on the first chunk
      if (lastUpdateAt === 0 || now - lastUpdateAt > 100) {
        lastUpdateAt = now;
        options.onProgress?.({
          downloaded: options.existingSize + transferredInSession,
          total: options.totalSize,
          transferredInSession
        });
      }
    }

    // Final update to ensure 100% is displayed
    options.onProgress?.({
      downloaded: options.existingSize + transferredInSession,
      total: options.totalSize,
      transferredInSession
    });
  }
  finally {
    await fd.close();
    reader.releaseLock();
  }
}
