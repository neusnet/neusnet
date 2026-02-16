import { getPoolPath } from "../core/storage";
import type { Manifest, ServerContext } from "../types";

/**
 * Server daemon
 */
export async function startDaemon(port: number, storageRoot: string) {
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
          <!DOCTYPE html>
          <html lang="en">
          <head>
              <meta charset="UTF-8">
              <meta name="viewport" content="width=device-width, initial-scale=1.0">
              <title>Neusnet Explorer - ${decodedPath}</title>
              <link rel="preconnect" href="https://fonts.googleapis.com">
              <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
              <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600&display=swap" rel="stylesheet">
              <style>
                  :root {
                      --bg: #0a0a0c;
                      --card: rgba(255, 255, 255, 0.03);
                      --border: rgba(255, 255, 255, 0.08);
                      --text: #e0e0e6;
                      --accent: #5d5dff;
                      --accent-glow: rgba(93, 93, 255, 0.3);
                  }
                  .bc-link {
                      color: inherit;
                      text-decoration: none;
                      opacity: 0.6;
                      transition: all 0.2s ease;
                  }
                  .bc-link:hover {
                      opacity: 1;
                      color: var(--accent);
                  }
                  body {
                      margin: 0;
                      padding: 40px 20px;
                      background-color: var(--bg);
                      background-image:
                          radial-gradient(circle at 20% 20%, rgba(93, 93, 255, 0.05) 0%, transparent 40%),
                          radial-gradient(circle at 80% 80%, rgba(200, 50, 255, 0.05) 0%, transparent 40%);
                      color: var(--text);
                      font-family: 'Outfit', sans-serif;
                      min-height: 100vh;
                  }
                  .container {
                      max-width: 900px;
                      margin: 0 auto;
                  }
                  header {
                      margin-bottom: 40px;
                  }
                  h1 {
                      font-size: 2.5rem;
                      font-weight: 600;
                      margin: 0 0 10px 0;
                      letter-spacing: -0.02em;
                  }
                  .breadcrumb {
                      color: rgba(255, 255, 255, 0.5);
                      font-size: 0.9rem;
                  }
                  .explorer {
                      background: var(--card);
                      backdrop-filter: blur(12px);
                      border: 1px solid var(--border);
                      border-radius: 20px;
                      overflow: hidden;
                      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.4);
                  }
                  .item {
                      display: flex;
                      align-items: center;
                      padding: 16px 24px;
                      text-decoration: none;
                      color: var(--text);
                      border-bottom: 1px solid var(--border);
                      transition: all 0.2s ease;
                  }
                  .item:last-child { border-bottom: none; }
                  .item:hover {
                      background: rgba(255, 255, 255, 0.05);
                      padding-left: 28px;
                  }
                  .icon {
                      width: 32px;
                      height: 32px;
                      margin-right: 16px;
                      display: flex;
                      align-items: center;
                      justify-content: center;
                      background: rgba(255, 255, 255, 0.05);
                      border-radius: 8px;
                      font-size: 1.2rem;
                  }
                  .name {
                      flex-grow: 1;
                      font-weight: 400;
                  }
                  .parent-link {
                      color: var(--accent);
                      font-weight: 600;
                      font-size: 0.9rem;
                      margin-bottom: 10px;
                      display: inline-block;
                      text-decoration: none;
                  }
                  footer {
                      margin-top: 40px;
                      text-align: center;
                      font-size: 0.8rem;
                      color: rgba(255, 255, 255, 0.3);
                      text-transform: uppercase;
                      letter-spacing: 0.1em;
                  }
              </style>
          </head>
          <body>
              <div class="container">
                  <header>
                      <h1>Neusnet Explorer</h1>
                      <div class="breadcrumb">
                        ${(() => {
                          const pathParts = decodedPath.split("/").filter(Boolean);
                          let bc = `<a href="/" class="bc-link">Protocol Gateway</a>`;
                          let current = "";
                          for (const part of pathParts) {
                              current += `/${part}`;
                              bc += ` &gt; <a href="${current}/" class="bc-link">${part}</a>`;
                          }
                          return bc;
                        })()}
                      </div>
                  </header>
                  ${decodedPath !== "/" ? '<a href=".." class="parent-link">← Back to Parent</a>' : ""}

                  <div class="explorer">
                    ${items.map(item => {
                      const isDir = item.endsWith("/");
                      const name = isDir ? item.slice(0, -1) : item;
                      const icon = isDir ? "📁" : "📄";
                      return `
                      <a href="${item}" class="item">
                          <span class="icon">${icon}</span>
                          <span class="name">${name}</span>
                      </a>`;
                    }).join("")}
                  </div>
                  <footer>
                      Node ID: example.local &bull; Neusnet v1.0-Alpha
                  </footer>
              </div>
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