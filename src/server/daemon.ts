import { getPoolPath } from "../core/storage";
import type { BlobMetadata, Manifest, ServerContext } from "../types";

/**
 * Server daemon
 */
export async function startDaemon(port: number, storageRoot: string) {
  // const metaMap = await buildMetaMap(`${storageRoot}/neusnet.manifest.json`);
  const context = await buildContext(`${storageRoot}/neusnet.manifest.json`);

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

        const meta = context.hashes.get(hash);
        const contentType = meta?.mimeType || "application/octet-stream";
        const fileName = meta?.fileName || "download";

        if (!(await file.exists())) return new Response("File not found", {status: 404});

        return new Response(file, {
          headers: {
            "Content-Type": contentType,
            "Content-Dispotion": `inline; filename="${fileName}"`
          },
          status: 200
        });
      }

      // 3. Smart Resolver (Gateway)
      // Check if the path exists on our virtual filesyste.
      const decodedPath = decodeURIComponent(url.pathname);
      const canonicalPath = (decodedPath.endsWith("/") && decodedPath !== "/")
        ? decodedPath.slice(0, -1)
        : decodedPath;
      const pathMeta = context.paths.get(decodedPath) || context.paths.get(canonicalPath);

      if (pathMeta) {
        const poolPath = getPoolPath(pathMeta.hash, storageRoot);
        const file = Bun.file(poolPath);

        if (await file.exists()) {
          return new Response(file, {
            headers: { "Content-Type": pathMeta.mimeType },
            status: 200
          })
        }
      }

      // 4. Directoy explorer
      const contents = context.directories.get(canonicalPath);
      if (contents) {
        // REDIRECT: If it's a directory, the BROWSER url must end in /
        if (!url.pathname.endsWith("/")) {
          return Response.redirect(url.href + "/", 301);
        }

        // Directory Listing
        const items = Array.from(contents).sort();
        const html = `
          <html>
            <head><title>Index of ${decodedPath}</title></head>
            <body>
              <h1>Index of ${decodedPath}</h1>
              <ul>
                ${decodedPath !== "/" ? '<li><a href="..">.. (Parent)</a></li>' : ""}
                ${items.map(item => {
                  const isDir = item.endsWith("/");
                  const link = item;
                  return `<li><a href="${link}">${item}</a></li>`;
                }).join("\n")}
              </ul>
              <hr>
              <p>Neusnet Daemon v1.0-alpha</p>
            </body>
          </html>
        `;

        return new Response(html, {headers: {"Content-Type": "text/html"}});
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

/**
 * Build a server context from the manifest files
 *
 * @param manifestFile
 * @returns A server context
 */
export async function buildContext(manifestFile: string): Promise<ServerContext> {
  const context: ServerContext = {
    hashes: new Map(),
    paths: new Map(),
    directories: new Map(),
  };

  try {
    const file = Bun.file(manifestFile);
    if (await file.exists()) {
      const manifest: Manifest = await file.json();

      for (const bucket of manifest.content.buckets) {
        const bucketBase = bucket.path.endsWith("/") ? bucket.path : bucket.path + "/";

        for (const fileMeta of bucket.files) {
          const cleanHash = fileMeta.hash.replace("sha256:", "");
          const absoluteVirtualPath = "/" + (bucketBase + fileMeta.path).replace(/^\/+/, "");

          // 1. Map by Hash (for blob direct access)
          context.hashes.set(cleanHash, {
            fileName: fileMeta.path.split("/").pop()!,
            mimeType: fileMeta.mimeType
          });

          // 2. Map by Path (for the Gateway Browser)
          context.paths.set(absoluteVirtualPath, {
            hash: cleanHash,
            mimeType: fileMeta.mimeType,
            size: fileMeta.size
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