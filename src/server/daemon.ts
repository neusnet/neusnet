import type { Server } from "bun";
import { existsSync, readdirSync, watch } from "fs";
import { dirname, join } from "path";
import { getMemoryLimit } from "../core/config";
import { Logger } from "../core/logger";
import { loadSubscriptions } from "../core/subscription";
import type { Manifest, ServerContext } from "../types";
import { handleGatewayRequest } from "./gateway";
import { handleProtocolRequest } from "./protocol";
import { render404 } from "./templates/404.template";

const log = new Logger("daemon");

/**
 * Starts the Neusnet protocol node.
 *
 * @param port
 * @param context
 * @param storageRoot
 * @returns
 */
export async function startNode(
  port: number,
  context: ServerContext | null,
  storageRoot: string,
  hostname: string = "127.0.0.1"
): Promise<Server<undefined>> {
  if (!context) {
    context = await buildContext(`${storageRoot}/neusnet.manifest.json`, storageRoot);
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
        const url = new URL(request.url);

        // Protocol requests
        const protocolResponse = await handleProtocolRequest(url, safeContext, storageRoot);
        if (protocolResponse) return protocolResponse;

        return new Response("Not found", { status: 404 });
      }
    });
  } catch (err: any) {
    if (err.code === "EADDRINUSE") {
      throw new Error(`Port ${port} is already in use by another process. Ensure no other Neusnet node is running.`);
    }
    throw err;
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
    context = await buildContext(`${storageRoot}/neusnet.manifest.json`, storageRoot);
    log.info(`🌐 Neusnet Gateway: Web Interface active [Port ${port}]`);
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
  } catch (err: any) {
    if (err.code === "EADDRINUSE") {
      throw new Error(`Port ${port} (Gateway) is already in use. Try a different port using the --port flag.`);
    }
    throw err;
  }
}

/**
 * Starts the Neusnet daemon.
 *
 * @param port
 * @param storageRoot
 * @param withDiscovery
 * @returns
 */
export async function startDaemon(
  port: number,
  storageRoot: string,
  withDiscovery: boolean = false,
  hostname: string = process.env.NEUS_HOST || "127.0.0.1"
): Promise<void> {
  const manifestPath = `${storageRoot}/neusnet.manifest.json`;
  const storageDir = dirname(manifestPath);

  // 1. Initial Load
  let context = await buildContext(manifestPath, storageRoot);
  /**
   * Helper to perform an atomic swap of context data.
   * This ensures the server keeps running while the maps are updated.
   *
   * SECURITY/PERFORMANCE: This is now debounced and serialized to prevent
   * "Watcher Storms" during mirroring that would otherwise exhaust RAM.
   */
  let swapTimeout: any = null;
  let isSwapping = false;
  let pendingSwap = false;

  const performContextSwap = async (isDeletion = false) => {
    // 1. Debounce logic: Delay the swap to allow multiple file events to bundle
    if (swapTimeout) clearTimeout(swapTimeout);

    swapTimeout = setTimeout(async () => {
      // 2. Serialization: Ensure only one buildContext runs at a time
      if (isSwapping) {
        pendingSwap = true;
        return;
      }

      isSwapping = true;
      log.info(isDeletion ? "🗑️  Manifest deleted. Clearing context..." : "♻️  Manifest change detected. Updating context...");

      try {
        // If deleted, context is built from a non-existent path to get an empty context
        const newContext = await buildContext(isDeletion ? "" : manifestPath, storageRoot);

        // Protocol Guardrail: Atomic Swap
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
        // 3. Chain logic: If an event happened during the swap, run it again once
        if (pendingSwap) {
          pendingSwap = false;
          // Trigger again (it will be debounced)
          performContextSwap(isDeletion);
        }
      }
    }, 500); // 500ms debounce window
  };
  // Cache the existence state for reliable change detection
  let lastKnownExists = existsSync(manifestPath);

  // 2. Surgical Context Watchers
  // Explicitly avoid watching the root storage directory (which contains the pool)
  // as it would trigger a "Watcher Storm" during every sync operation.

  // A. Local Manifest Polling (Resilient fallback)
  const { watchFile } = await import("fs");
  watchFile(manifestPath, { interval: 1000 }, async (curr, prev) => {
    if (curr.mtimeMs !== prev.mtimeMs && curr.size > 0) {
      await performContextSwap(false);
    }
  });

  // B. Mirror Sector Watcher
  // Handles discovery of new mirrored domains and manifest updates.
  const mirrorDir = join(storageRoot, "mirror");
  if (!existsSync(mirrorDir)) {
    const { mkdirSync } = await import("fs");
    mkdirSync(mirrorDir, { recursive: true });
  }

  // Surgical Watcher: Recursive watch on the mirror sector
  watch(mirrorDir, { recursive: true }, async (event, filename) => {
    // Only trigger re-index for manifest changes, never for individual blobs
    if (filename === "neusnet.manifest.json" || filename?.endsWith(".json")) {
        await performContextSwap(false);
    }
  });

  // C. Subscription Watcher
  const subscriptionPath = join(storageRoot, "subscriptions.json");
  watchFile(subscriptionPath, { interval: 2000 }, async (curr, prev) => {
    if (curr.mtimeMs !== prev.mtimeMs) {
      await performContextSwap(false);
    }
  });

  // D. Pool Watcher (Aggressive but debounced)
  // Ensures the dashboard file counts/sizes update as sync progresses.
  const poolDir = join(storageRoot, "pool");
  if (existsSync(poolDir)) {
    watch(poolDir, { recursive: true }, async () => {
       await performContextSwap(false);
    });
  }

  // 3. Start Memory Safeguard
  startMemoryMonitor();

  // Log initial state
  if (!existsSync(manifestPath)) {
    log.info(`ℹ️  Waiting for manifest at: ${manifestPath}`);
  }
  // Start servers...
  const nodePort = parseInt(process.env.NEUS_PORT || "22123");
  await startNode(nodePort, context, storageRoot, hostname);
  await startGateway(port, context, storageRoot, hostname);

  // 3. LAN Discovery (mDNS)
  if (withDiscovery && context.domain) {
    const { advertiseNode } = await import("../core/network");
    advertiseNode(context.domain, nodePort);
  } else if (!withDiscovery) {
    log.info("🔒 LAN Discovery: Disabled (Use --with-discovery to enable)");
  }

  log.info(`🌌 Starting Neusnet Lifecycle...`);
  log.info(`   🛡️  Protocol Node active on port ${nodePort}`);
  log.info(`   📂 Storage initialized at: ${storageRoot}`);
  log.info(`   🌐 Web Gateway active on port ${port}`);
  log.info(`✨ System operation: NOMINAL`);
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
      const mirrorManifestPath = join(mirrorRoot, domain, "neusnet.manifest.json");
      // Mirrored content is namespaced under /mirror/<domain>/
      const virtualPrefix = `/mirror/${domain}`;
      await ingestManifest(mirrorManifestPath, virtualPrefix, context, storageRoot);
    }
  }

  return context;
}

/**
 * Helper to ingest a manifest and its buckets into the server context.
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

    context.bucketCount += manifest.content.buckets.length;

    for (const bucket of manifest.content.buckets) {
      context.totalSize += bucket.total_size;
      context.fileCount += bucket.file_count;

      // 2. STITCHING: Link the bucket path from root, including prefix
      const normalizedBucketPath = bucket.path.replace(/^\/+/, "");
      const fullVirtualPath = virtualPrefix
        ? join(virtualPrefix, normalizedBucketPath).replace(/\\/g, "/")
        : "/" + normalizedBucketPath;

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
