import { getPoolPath } from "../core/storage";
import type { BlobMetadata, Manifest } from "../types";

/**
 * Server daemon
 */
export async function startDaemon(port: number, storageRoot: string) {
  const metaMap = await buildMetaMap(`${storageRoot}/neusnet.manifest.json`);

  return Bun.serve({
    port: port,
    async fetch(request: Request) {
      const url = new URL(request.url);

      // 1. Endpoint: /.well-known/neusnet.manifest.json
      // Serve the file: neusnet.manifest.json at the URL: /.well-known/neusnet.manifest.json
      if (url.pathname === "/.well-known/neusnet.manifest.json") {
        const file = Bun.file(`${storageRoot}/neusnet.manifest.json`);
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
        const contentType = metaMap.get(hash)?.mimeType || "application/octet-stream";
        const fileName = metaMap.get(hash)?.fileName || "download";
        if (!(await file.exists())) return new Response("File not found", {status: 404});

        // Bun handles range requests automatically
        return new Response(file, {
          headers: {"Content-Type": contentType, "Content-Disposition": `inline; filename="${fileName}"`},
        });
      }

      return new Response("Not found", {status: 404})
    }
  });
}

/**
 * Build a metadata map from the manifest files
 * @param manifestFile
 * @returns A map of hash to metadata
 */
export async function buildMetaMap(manifestFile: string):
Promise<Map<string, BlobMetadata>> {
  const metaMap = new Map<string, BlobMetadata>();

  try  {
    const manifestFiles = Bun.file(manifestFile);
    if (await manifestFiles.exists()) {
      const manifest: Manifest = await manifestFiles.json();
      for (const bucket of manifest.content.buckets) {
        for (const file of bucket.files) {
          const cleanHash = file.hash.replace("sha256:", "");
          const fileName = file.path.split("/").pop();
          metaMap.set(cleanHash, {fileName: fileName!, mimeType: file.mimeType});
        }
      }
    }
  } catch (err) {
    console.warn("Proceeding without MIME mappings (manifest missing or invalid).");
  }

  return metaMap;
}