import { existsSync, watch } from "fs";
import { basename, dirname } from "path";
import { getPoolPath } from "../core/storage";
import type { BucketIndex, Manifest, ServerContext } from "../types";
import { handleGatewayRequest } from "./gateway";
import { handleProtocolRequest } from "./protocol";

export async function startNode(
  port: number,
  context: ServerContext | null,
  storageRoot: string
) {
  if (!context) {
    context = await buildContext(`${storageRoot}/neusnet.manifest.json`, storageRoot);
    console.log(`🛡️  Neusnet Node: Protocol Engine active [Port ${port}]`);
    console.log(`📂 Pool linked at: ${storageRoot}`);
  }

  const safeContext = context;

  return Bun.serve({
    port: port,
    idleTimeout: 255,
    async fetch(request: Request) {
      const url = new URL(request.url);

      // Protocol requests
      const protocolResponse = await handleProtocolRequest(url, safeContext, storageRoot);
      if (protocolResponse) return protocolResponse;

      return new Response("Not found", { status: 404 })
    }
  });
}

export async function startGateway(
  port: number,
  context: ServerContext | null,
  storageRoot: string
) {
  if (!context) {
    context = await buildContext(`${storageRoot}/neusnet.manifest.json`, storageRoot);
    console.log(`🌐 Neusnet Gateway: Web Interface active [Port ${port}]`);
    console.log(`💎 Explorer namespace: /neus/`);
  }

  // Capture the narrowed type in a const
  const safeContext = context;

  return Bun.serve({
    port: port,
    idleTimeout: 255,
    async fetch(request: Request) {
      // Gateway requests
      const gatewayResponse = await handleGatewayRequest(request, safeContext, storageRoot);
      if (gatewayResponse) return gatewayResponse;

      return new Response("Not found", { status: 404 })
    }
  });
}

/**
 * Server daemon
 */
export async function startDaemon(port: number, storageRoot: string) {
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
    context.hashes = newContext.hashes;
    context.paths = newContext.paths;
    context.directories = newContext.directories;

    console.log(isDeletion ? "✅ Context cleared." : "✅ Context updated.");
  };
  // Cache the existence state for reliable change detection
  let lastKnownExists = existsSync(manifestPath);

  // 2. Unified State-Driven Watcher
  // Watching the directory is much more reliable for creation/deletion
  watch(storageDir, async (event, filename) => {
    const currentExists = existsSync(manifestPath);
    const target = 'neusnet.manifest.json';
    const isManifest = filename === target || (filename && basename(filename) === target);

    // Trigger reload if:
    // 1. Direct hit on the manifest filename
    // 2. The manifest state changed (e.g., just deleted or created)
    // 3. filename is null (OS fallback for some unlinking events)
    if (isManifest || currentExists !== lastKnownExists || filename === null) {
      lastKnownExists = currentExists;
      await performContextSwap(!currentExists);
    }
  });

  // Log initial state
  if (!existsSync(manifestPath)) {
    console.log("ℹ️  Waiting for manifest at:", manifestPath);
  }
  // Start servers...
  const nodePort = 22123;
  await startNode(nodePort, context, storageRoot);
  await startGateway(port, context, storageRoot);

  console.log(`🌌 Starting Neusnet Lifecycle...`);
  console.log(`   🛡️  Protocol Node active on port ${nodePort}`);
  console.log(`   📂 Storage initialized at: ${storageRoot}`);
  console.log(`   🌐 Web Gateway active on port ${port}`);
  console.log(`✨ System operation: NOMINAL`);
}

/**
 * Build a server context from the manifest files
 *
 * @param manifestFile
 * @returns A server context
 */
export async function buildContext(manifestFile: string, storageRoot: string):
  Promise<ServerContext> {
  const context: ServerContext = {
    domain: "unknown.local",
    hashes: new Map(),
    paths: new Map(),
    directories: new Map(),
  };

  try {
    const file = Bun.file(manifestFile);
    if (await file.exists()) {
      const manifest: Manifest = await file.json();
      context.domain = manifest.domain;

      for (const bucket of manifest.content.buckets) {
        // Shard resolution
        const cleanShardHash = bucket.index_hash.replace("sha256:", "");
        const shardPart = getPoolPath(cleanShardHash, storageRoot);
        const shardFile = Bun.file(shardPart);
        if (!(await shardFile.exists())) {
          console.warn(`⚠️  Missing Bucket Shard: ${bucket.id} (${cleanShardHash})`);
          continue;
        }

        const bucketIndex: BucketIndex = await shardFile.json();

        const bucketBase = bucket.path.endsWith("/") ? bucket.path : bucket.path + "/";

        for (const fileMeta of bucketIndex.files) {
          const cleanHash = fileMeta.hash.replace("sha256:", "");
          const absoluteVirtualPath = "/" + (bucketBase + fileMeta.path).replace(/^\/+/, "");

          // 1. Map by Hash (for blob direct access)
          context.hashes.set(cleanHash, {
            file_name: fileMeta.path.split("/").pop()!,
            mime_type: fileMeta.mime_type
          });

          // 2. Map by Path (for the Gateway Browser)
          context.paths.set(absoluteVirtualPath, {
            hash: cleanHash,
            mime_type: fileMeta.mime_type,
            size: fileMeta.size,
            file_name: fileMeta.path.split("/").pop()!
          });

          // 3. Map Directories (for the Gateway Browser)
          // Example: /images/profile/my-profile.jpg
          const parts = absoluteVirtualPath.split("/").filter(Boolean); // removes empty strings
          let dirPath = "/";

          for (let i = 0; i < parts.length; i++) {
            const isFile = i === parts.length - 1;
            const entryName = parts[i] + (isFile ? "" : "/");

            if (!context.directories.has(dirPath)) {
              context.directories.set(dirPath, new Set());
            }
            context.directories.get(dirPath)!.add(entryName);

            // Move deeper into the tree
            if (!isFile) {
              dirPath = dirPath + (dirPath === "/" ? "" : "/") + parts[i];
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn("⚠️  Failed to build server context:", err);
  }

  return context;
}