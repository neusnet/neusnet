import type { Server } from "bun";
import { existsSync, readdirSync, watch } from "fs";
import { dirname, join } from "path";
import { crawlMerkleDag } from "../core/resolve";
import type { Manifest, ServerContext } from "../types";
import { handleGatewayRequest } from "./gateway";
import { handleProtocolRequest } from "./protocol";
import { render404 } from "./templates/404.template";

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
    console.log(`🛡️  Neusnet Node: Protocol Engine active [Port ${port}]`);
    console.log(`📂 Pool linked at: ${storageRoot}`);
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
    console.log(`🌐 Neusnet Gateway: Web Interface active [Port ${port}]`);
    console.log(`💎 Explorer namespace: /neus/`);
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
   */
  const performContextSwap = async (isDeletion = false) => {
    console.log(isDeletion ? "🗑️  Manifest deleted. Clearing context..." : "♻️  Manifest change detected. Updating context...");

    // If deleted, context is built from a non-existent path to get an empty context
    const newContext = await buildContext(isDeletion ? "" : manifestPath, storageRoot);
    context.domain = newContext.domain;
    context.bucketCount = newContext.bucketCount;
    context.totalSize = newContext.totalSize;
    context.hashes = newContext.hashes;
    context.paths = newContext.paths;
    context.directories = newContext.directories;

    console.log(isDeletion ? "✅ Context cleared." : `✅ Context updated: ${context.bucketCount} buckets, ${context.paths.size} files, ${(context.totalSize / (1024 * 1024)).toFixed(2)} MB`);
  };
  // Cache the existence state for reliable change detection
  let lastKnownExists = existsSync(manifestPath);

  // 2. Hybrid Resilience Watcher
  // Standard inotify (watch()) often fails in Docker volumes.
  // We use watchFile() as a polling fallback for content changes,
  // while keeping watch() for structural events like creation/deletion.

  // A. Polling Fallback (Docker-friendly)
  const { watchFile } = await import("fs");
  watchFile(manifestPath, { interval: 1000 }, async (curr, prev) => {
    if (curr.mtimeMs !== prev.mtimeMs && curr.size > 0) {
      await performContextSwap(false);
    }
  });

  // B. Directory Watcher (Structural events)
  const watchOptions = { recursive: true }; // Attempt recursive watch for mirror updates

  watch(storageDir, async (event, filename) => {
    // If a manifest in a mirror directory changed, or the root manifest changed
    if (filename === "neusnet.manifest.json" || filename?.endsWith(".json")) {
        await performContextSwap(false);
    }
  });

  // C. Mirror Sector Watcher
  const mirrorDir = join(storageRoot, "mirror");
  if (existsSync(mirrorDir)) {
    watch(mirrorDir, { recursive: true }, async (event, filename) => {
       if (filename?.endsWith("neusnet.manifest.json")) {
           await performContextSwap(false);
       }
    });
  }

  // Log initial state
  if (!existsSync(manifestPath)) {
    console.log("ℹ️  Waiting for manifest at:", manifestPath);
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
    console.log("🔒 LAN Discovery: Disabled (Use --with-discovery to enable)");
  }

  console.log(`🌌 Starting Neusnet Lifecycle...`);
  console.log(`   🛡️  Protocol Node active on port ${nodePort}`);
  console.log(`   📂 Storage initialized at: ${storageRoot}`);
  console.log(`   🌐 Web Gateway active on port ${port}`);
  console.log(`✨ System operation: NOMINAL`);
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
    hashes: new Map(),
    paths: new Map(),
    directories: new Map(),
  };

  // 1. Ensure the absolute root exists in the directory map
  if (!context.directories.has("/")) {
    context.directories.set("/", new Set());
  }

  // 2. Load Local Manifest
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

    // Only set domain from primary manifest if prefix is empty
    if (!virtualPrefix) {
      context.domain = manifest.domain;
    }

    context.bucketCount += manifest.content.buckets.length;

    for (const bucket of manifest.content.buckets) {
      context.totalSize += bucket.total_size;

      // 2. STITCHING: Link the bucket path from root, including prefix
      const normalizedBucketPath = bucket.path.replace(/^\/+/, "");
      // Re-join with prefix if it exists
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

      // 3. CRAWL: Process the content inside the bucket
      const normalizedBase = fullVirtualPath.replace(/\/$/, "") || "/";
      await crawlMerkleDag(
        bucket.index_hash,
        normalizedBase,
        context,
        storageRoot
      );
    }
  } catch (err) {
    if (manifestFile !== "") {
        console.warn(`⚠️  Failed to ingest manifest ${manifestFile}:`, err);
    }
  }
}
