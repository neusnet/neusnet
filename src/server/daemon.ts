import { getPoolPath } from "../core/storage";
import type { Manifest } from "../types";

/**
 * Server daemon
 */
export async function startDaemon(port: number, storageRoot: string) {
  const mimeMap = await buildMimeMap(`${storageRoot}/neusnet.json`);

  return Bun.serve({
    port: port,
    async fetch(request: Request) {
      const url = new URL(request.url);

      // 1. Endpoint: /.well-known/neusnet.json
      // Serve the file: neusnet.json at the URL: /.well-known/neusnet.json
      if (url.pathname === "/.well-known/neusnet.json") {
        const file = Bun.file(`${storageRoot}/neusnet.json`);
        if (!(await file.exists())) return new Response("File not found", {status: 404});

        return new Response(file, {
          headers: {"Content-Type": "application/json"},
          status: 200
        });
      }

      // 2. Endpoint: /neus/sha256/:hash
      // Serves the content blob
      if (url.pathname.startsWith("/neus/sha256")) {
        const hash = url.pathname.split("/").pop();
        if (!hash) return new Response("Hash missing", {status: 400});

        const poolPath = getPoolPath(hash, storageRoot);
        const file = Bun.file(poolPath);
        const contentType = mimeMap.get(hash) || "application/octet-stream";
        if (!(await file.exists())) return new Response("File not found", {status: 404});

        // Bun handles range requests automatically
        return new Response(file, {
          headers: {"Content-Type": contentType},
        });
      }

      return new Response("Not found", {status: 404})
    }
  });
}

/**
 * Build a MIME type map from the manifest file
 * @param manifestFile
 * @returns
 */
export async function buildMimeMap(manifestFile: string): Promise<Map<string, string>> {
  const mimeMap = new Map<string, string>();
  try  {
    const manifestFiles = Bun.file(manifestFile);
    if (await manifestFiles.exists()) {
      const manifest: Manifest = await manifestFiles.json();
      for (const bucket of manifest.content.buckets) {
        for (const file of bucket.files) {
          const noHash = file.hash.replace("sha256:", "");
          mimeMap.set(noHash, file.mimeType);
        }
      }
    }
  } catch (e) {
    console.warn("Proceeding without MIME mappings (manifest missing or invalid).");
  }

  return mimeMap;
}