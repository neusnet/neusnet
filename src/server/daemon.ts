import type { Server } from "bun";
import { existsSync, readdirSync, watch } from "fs";
import { join } from "path";
import { getMemoryLimit } from "../core/config";
import { MANIFEST_FILENAME } from "../core/constants";
import { Logger } from "../core/logger";
import { getPoolPath } from "../core/storage";
import { parseBlobsTemplate } from "../core/utils/network";
import { loadSubscriptions } from "../core/subscription";
import type { Manifest, ServerContext, SystemError } from "../types";
import { handleGatewayRequest } from "./gateway";
import { handleProtocolRequest, withCors } from "./protocol";
import { render404 } from "./templates/404.template";

const log = new Logger("daemon");

/**
 * Helper to sanitize hashes for the pool, supporting both prefixed and raw hex.
 */
function sanitizeHash(hash: string): string {
  return hash.startsWith("sha256:") ? hash.substring(7) : hash;
}

/**
 * Starts the Neusnet protocol node.
 *
 * @param port
 * @param context
 * @param storageRoot
 * @param hostname
 * @returns
 */
export async function startNode(
  port: number,
  context: ServerContext | null,
  storageRoot: string,
  hostname: string = "127.0.0.1"
): Promise<Server<undefined>> {
  if (!context) {
    context = await buildContext(join(storageRoot, MANIFEST_FILENAME), storageRoot);
    log.info(`🛡️  Neusnet Node: Protocol Engine active [Port ${port}]`);
    log.info(`📂 Pool linked at: ${storageRoot}`);
  }

  const safeContext = context;

  try {
    return Bun.serve({
      port: port,
      hostname: hostname,
      idleTimeout: 255,
      async fetch(request: Request) {
        // Protocol requests
        const protocolResponse = await handleProtocolRequest(request, safeContext, storageRoot);
        if (protocolResponse) return protocolResponse;

        // A missing blob must stay readable to a browser, so the 404 carries CORS too
        return withCors(new Response("Not found", { status: 404 }));
      }
    });
  } catch (err: unknown) {
    const error = err as SystemError;
    if (error.code === "EADDRINUSE") {
      throw new Error(`Port ${port} is already in use by another process. Ensure no other Neusnet node is running.`);
    }
    throw error;
  }
}

/**
 * Starts the Neusnet web gateway.
 *
 * @param port
 * @param context
 * @param storageRoot
 * @returns
 */
export async function startGateway(
  port: number,
  context: ServerContext | null,
  storageRoot: string,
  hostname: string = "127.0.0.1"
): Promise<Server<undefined>> {
  if (!context) {
    context = await buildContext(join(storageRoot, MANIFEST_FILENAME), storageRoot);
    log.info(`🌐 Neusnet Gateway: Web Interface active [Port ${port}]`);
    log.info(`📊 Dashboard: /dashboard/`);
    log.info(`💎 Explorer namespace: /neus/`);
  }

  // Capture the narrowed type in a const
  const safeContext = context;

  try {
    return Bun.serve({
      port: port,
      hostname: hostname,
      idleTimeout: 255,
      async fetch(request: Request) {
        // Gateway requests
        const gatewayResponse = await handleGatewayRequest(request, safeContext, storageRoot);
        if (gatewayResponse) return gatewayResponse;

        const url = new URL(request.url);
        const html = render404(url.pathname, safeContext.domain);
        return new Response(html, {
          status: 404,
          headers: { "Content-Type": "text/html" }
        });
      }
    });
  } catch (err: unknown) {
    const error = err as SystemError;
    if (error.code === "EADDRINUSE") {
      throw new Error(`Port ${port} (Gateway) is already in use. Try a different port using the --port flag.`);
    }
    throw error;
  }
}

/**
 * Starts the Neusnet daemon.
 *
 * @param port Gateway/Primary port
 * @param storageRoot
 * @param hostname
 * @param mode The mode to run in: 'both', 'node', or 'gateway'
 * @returns
 */
export async function startDaemon(
  port: number,
  storageRoot: string,
  hostname: string = process.env.NEUS_HOST || "127.0.0.1",
  mode: "both" | "node" | "gateway" = "both"
): Promise<void> {
  const manifestPath = join(storageRoot, MANIFEST_FILENAME);

  // 1. Initial Load
  let context = await buildContext(manifestPath, storageRoot);

  // ... (watcher logic stays the same) ...
  let swapTimeout: any = null;
  let isSwapping = false;
  let pendingSwap = false;

  const performContextSwap = async (source: string, isDeletion = false) => {
    if (swapTimeout) clearTimeout(swapTimeout);

    swapTimeout = setTimeout(async () => {
      if (isSwapping) {
        pendingSwap = true;
        return;
      }

      isSwapping = true;
      log.info(isDeletion ? `🗑️  Manifest deleted [${source}]. Clearing context...` : `♻️  Manifest change detected [${source}]. Updating context...`);

      try {
        const newContext = await buildContext(isDeletion ? "" : manifestPath, storageRoot);

        context.domain = newContext.domain;
        context.bucketCount = newContext.bucketCount;
        context.fileCount = newContext.fileCount;
        context.totalSize = newContext.totalSize;
        context.subscriptions = newContext.subscriptions;
        context.manifests = newContext.manifests;
        context.hashes = newContext.hashes;
        context.paths = newContext.paths;
        context.directories = newContext.directories;

        log.info(isDeletion ? "✅ Context cleared." : `✅ Context updated: ${context.bucketCount} buckets, ${context.fileCount} files, ${(context.totalSize / (1024 * 1024)).toFixed(2)} MB`);
      } catch (err) {
        log.error("❌ Context swap failed:", err);
      } finally {
        isSwapping = false;
        if (pendingSwap) {
          pendingSwap = false;
          performContextSwap(source, isDeletion);
        }
      }
    }, 500);
  };

  // 2. Surgical Context Watchers
  const { watchFile } = await import("fs");
  watchFile(manifestPath, { interval: 1000 }, async (curr, prev) => {
    if (curr.mtimeMs !== prev.mtimeMs && curr.size > 0) {
      await performContextSwap("local-manifest");
    }
  });

  const mirrorDir = join(storageRoot, "mirror");
  if (!existsSync(mirrorDir)) {
    const { mkdirSync } = await import("fs");
    mkdirSync(mirrorDir, { recursive: true });
  }

  watch(mirrorDir, { recursive: true }, async (event, filename) => {
    if (filename === MANIFEST_FILENAME || filename?.endsWith(".json")) {
        await performContextSwap(`mirror:${filename || "unknown"}`);
    }
  });

  const subscriptionPath = join(storageRoot, "subscriptions.json");
  watchFile(subscriptionPath, { interval: 2000 }, async (curr, prev) => {
    if (curr.mtimeMs !== prev.mtimeMs && existsSync(subscriptionPath)) {
      await performContextSwap("subscriptions");
    }
  });

  // 3. Start Memory Safeguard
  startMemoryMonitor();

  const nodePort = parseInt(process.env.NEUS_PORT || "22123");

  // 4. Selective Server Start
  if (mode === "both" || mode === "node") {
    await startNode(nodePort, context, storageRoot, hostname);
    log.info(`🛡️  Protocol Node active on port ${nodePort}`);
  }

  if (mode === "both" || mode === "gateway") {
    await startGateway(port, context, storageRoot, hostname);
    log.info(`🌐 Web Gateway active on port ${port}`);
  }

  log.info(`🌌 Neusnet Lifecycle [Mode: ${mode.toUpperCase()}] started.`);
  log.info(`📂 Storage root: ${storageRoot}`);

  // 5. IPC Heartbeat
  if (process.send) {
    process.send({ type: "ready" });

    setInterval(() => {
      process.send!({
        type: "status",
        payload: {
          uptime: process.uptime(),
          memory: process.memoryUsage().heapUsed,
          files: context.fileCount,
          buckets: context.bucketCount
        }
      });
    }, 5000); // 5-second heartbeats
  }
}

/**
 * Build a server context from the manifest files
 *
 * @param manifestFile The primary manifest file (local origin)
 * @param storageRoot The root directory of the storage
 * @returns A server context
 */
export async function buildContext(
  manifestFile: string,
  storageRoot: string
): Promise<ServerContext> {
  const context: ServerContext = {
    domain: process.env.NEUS_DOMAIN || "unknown.local",
    blobsTemplate: parseBlobsTemplate(process.env.NEUS_BLOBS_PATH),
    bucketCount: 0,
    totalSize: 0,
    fileCount: 0,
    subscriptions: null,
    manifests: new Map(),
    hashes: new Map(),
    paths: new Map(),
    directories: new Map(),
  };

  // 1. Ensure the absolute root exists in the directory map
  if (!context.directories.has("/")) {
    context.directories.set("/", new Set());
  }

  // 2. Load Subscription Ledger
  context.subscriptions = await loadSubscriptions(storageRoot);

  // 3. Load Local Manifest
  await ingestManifest(manifestFile, "", context, storageRoot);

  // 3. Load Mirrored Manifests
  const mirrorRoot = join(storageRoot, "mirror");
  if (existsSync(mirrorRoot)) {
    const domains = readdirSync(mirrorRoot, { withFileTypes: true })
      .filter(dirent => dirent.isDirectory())
      .map(dirent => dirent.name);

    for (const domain of domains) {
      const mirrorManifestPath = join(mirrorRoot, domain, MANIFEST_FILENAME);
      // Mirrored content is namespaced under /mirror/<domain>/
      const virtualPrefix = `/mirror/${domain}`;
      await ingestManifest(mirrorManifestPath, virtualPrefix, context, storageRoot);
    }
  }

  return context;
}

/**
 * Helper to ingest a manifest and its buckets into the server context.
 *
 * @param manifestFile The manifest file to ingest.
 * @param virtualPrefix The virtual prefix to use for the manifest.
 * @param context The server context to ingest into.
 * @param storageRoot The root directory of the storage.
 * @returns A promise that resolves when the manifest is ingested.
 */
async function ingestManifest(
  manifestFile: string,
  virtualPrefix: string,
  context: ServerContext,
  storageRoot: string
): Promise<void> {
  try {
    const file = Bun.file(manifestFile);
    if (!(await file.exists())) return;

    const manifest: Manifest = await file.json();
    context.manifests.set(manifest.domain, manifest);

    // Only set domain from primary manifest if prefix is empty
    if (!virtualPrefix) {
      context.domain = manifest.domain;
    }

    const domainSubscription = context.subscriptions?.subscriptions[manifest.domain];

    for (const bucket of manifest.content.buckets) {
      // Delta Sync Optimization: Skip buckets whose root index is missing from the pool.
      const cleanRootHash = sanitizeHash(bucket.index_hash);
      const isPresent = existsSync(getPoolPath(cleanRootHash, storageRoot));

      // If mirrored, mirroring intent is checked for this bucket.
      // LOGIC: For mirrored domains, a subscription record for the bucket is REQUIRED.
      const isSubscribed = virtualPrefix === "" || (domainSubscription && domainSubscription.buckets[bucket.id] !== undefined);

      if (!isPresent || !isSubscribed) {
        continue;
      }

      // 2. STATS & STITCHING: Link the bucket path and calculate effective metrics
      const bucketSub = domainSubscription?.buckets[bucket.id];
      const targetPath = bucketSub?.target_path || "";

      let effectiveSize = bucket.total_size;
      let effectiveCount = bucket.file_count;

      if (targetPath) {
        // Dynamically resolve the size/count for the specific sub-folder
        const { resolvePathToEntry } = await import("../core/mirror");
        const entry = await resolvePathToEntry(bucket.index_hash, targetPath, storageRoot);
        if (entry) {
          effectiveSize = entry.size;
          effectiveCount = entry.count;
        }
      }

      context.totalSize += effectiveSize;
      context.fileCount += effectiveCount;
      context.bucketCount++; // Only count active/present buckets

      const normalizedBucketPath = bucket.path.replace(/^\/+/, "");
      let fullVirtualPath = virtualPrefix
        ? join(virtualPrefix, normalizedBucketPath).replace(/\\/g, "/")
        : "/" + normalizedBucketPath;

      // For delta-syncing a subpath, the virtual tree points directly to it.
      if (targetPath) {
        fullVirtualPath = join(fullVirtualPath, targetPath).replace(/\\/g, "/");
      }

      const pathParts = fullVirtualPath.replace(/^\/+/, "").split("/").filter(p => p !== "");
      let currentLevel = "/";

      for (const part of pathParts) {
        if (!context.directories.has(currentLevel)) {
          context.directories.set(currentLevel, new Set());
        }
        context.directories.get(currentLevel)!.add(part + "/");

        const nextLevel = (currentLevel === "/" ? "" : currentLevel) + "/" + part;
        if (!context.directories.has(nextLevel)) {
          context.directories.set(nextLevel, new Set());
        }
        currentLevel = nextLevel;
      }

      // LAZY LOADING: Increment metadata but DOCK THE CRAWLER.
      // Don't walk into the buckets until requested by a user.
    }
  } catch (err) {
    if (manifestFile !== "") {
        log.warn(`⚠️  Failed to ingest manifest ${manifestFile}: ${err}`);
    }
  }
}

/**
 * Actively monitors memory usage and triggers synchronous GC if pressure is high.
 *
 * @returns A function to stop the memory monitor.
 */
function startMemoryMonitor() {
  const limit = getMemoryLimit();
  const threshold = limit * 0.8; // Trigger GC at 80% usage

  setInterval(() => {
    const heapUsed = process.memoryUsage().heapUsed;
    if (heapUsed > threshold) {
      log.warn(`⚠️ High Memory Pressure (${(heapUsed / (1024*1024)).toFixed(1)}MB / ${(limit / (1024*1024)).toFixed(1)}MB). Triggering Synchronous GC...`);
      Bun.gc(true);
    }
  }, 5000); // Check every 5 seconds
}
