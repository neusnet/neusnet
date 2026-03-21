import { resolveDirectoryListing, resolveProtocolPath } from "../core/resolve";
import { getPoolPath } from "../core/storage";
import { getCanonicalPath, getVirtualPathFromUri } from "../core/utils/paths";
import type { Manifest, ServerContext } from "../types";
import { renderDashboard } from "./templates/dashboard.template";
import { renderError } from "./templates/error.template";
import { renderExplorer } from "./templates/explorer.template";

export async function handleGatewayRequest(
  request: Request,
  context: ServerContext,
  storageRoot: string
): Promise<Response | null> {
  const url = new URL(request.url);

  // 1. Handle the root (node dashboard)
  if (url.pathname === "/") {
    const html = renderDashboard(context);

    return new Response(html, { headers: { "Content-Type": "text/html" } });
  }

  // 2. The /neus Gateway
  if (url.pathname.startsWith("/neus/")) {
    const virtualPath = getVirtualPathFromUri(url);
    const canonicalPath = getCanonicalPath(virtualPath);

    const pathMeta = context.paths.get(canonicalPath);
    let finalMeta = pathMeta;
    let targetManifest: Manifest | null = null;
    let internalPath = canonicalPath;

    // --- LAZY RESOLUTION STRATEGY ---
    // If not in cache (Map is empty in Lazy Mode), resolve from disk
    if (!finalMeta) {
      const resolution = resolveManifestForPath(context, canonicalPath);
      targetManifest = resolution.manifest;
      internalPath = resolution.internalPath;

      if (targetManifest) {
        try {
          const resolved = await resolveProtocolPath(targetManifest, internalPath, storageRoot);
          if (resolved) {
            finalMeta = {
              hash: resolved.hash.replace("sha256:", ""),
              mime_type: resolved.mime_type,
              size: resolved.size,
              file_name: resolved.path.split("/").pop()!
            };
          }
        } catch (err: any) {
          return new Response(
            renderError("Data Inconsistency", "Could not resolve file path.", err.message, context.domain),
            { status: 500, headers: { "Content-Type": "text/html" } }
          );
        }
      }
    }

    if (finalMeta) {
      const poolPath = getPoolPath(finalMeta.hash, storageRoot);
      const file = Bun.file(poolPath);
      if (await file.exists()) {
        return new Response(file, {
          headers: {
            "Content-Type": finalMeta.mime_type,
            "X-Content-Type-Options": "nosniff",
            "Content-Disposition": `inline; filename="${encodeURIComponent(finalMeta.file_name)}"; filename*=UTF-8''${encodeURIComponent(finalMeta.file_name)}`
          },
          status: 200
        });
      }
    }

    // 3. Directory explorer
    let contents = context.directories.get(canonicalPath);
    let lazyEntries: any[] | null = null;

    if (!contents || contents.size === 0) {
      const resolution = resolveManifestForPath(context, canonicalPath);
      if (resolution.manifest) {
        try {
          const entries = await resolveDirectoryListing(resolution.manifest, resolution.internalPath, storageRoot);
          if (entries) {
            lazyEntries = entries;
          }
        } catch (err: any) {
          return new Response(
            renderError("Merkle Tree Broken", "A required shard is missing from the local pool.", err.message, context.domain),
            { status: 500, headers: { "Content-Type": "text/html" } }
          );
        }
      }
    }

    if (contents || lazyEntries || canonicalPath === "/") {
      if (!url.pathname.endsWith("/")) {
        return Response.redirect(url.href + "/", 301);
      }

      // --- Folder Download Feature ---
      if (url.searchParams.get("download") === "1") {
        const { resolveAllByPrefix } = await import("../core/resolve");
        const { loadManifest } = await import("../core/manifest");
        const manifestPath = `${storageRoot}/neusnet.manifest.json`;
        const manifest = await loadManifest(manifestPath, context.domain);

        if (manifest) {
          const files = await resolveAllByPrefix(manifest, canonicalPath, storageRoot);
          if (files.length > 0) {
            const folderName = canonicalPath.split("/").pop()! || "root";

            // ReadableStream to generate the TAR format on the fly
            // TAR uses 512-byte blocks. [Header] [Content] [Padding]
            const stream = new ReadableStream({
              async start(controller) {
                const { generateTarHeader, generateTarPadding, generateTarFooter } = await import("../core/utils/tar");

                for (const item of files) {
                  const poolPath = getPoolPath(item.meta.hash.replace("sha256:", ""), storageRoot);
                  const fileData = await Bun.file(poolPath).arrayBuffer();
                  const size = fileData.byteLength;

                  // Remove the root path from the virtual path to get the content path
                  const relativePath = canonicalPath.split("/").slice(1).join("/");
                  const contentPath = item.virtualPath.split(relativePath).splice(1).join("/");
                  const cleanContentPath = contentPath.replace(/^\//, "");

                  const header = generateTarHeader(cleanContentPath, size);

                  controller.enqueue(header);
                  controller.enqueue(new Uint8Array(fileData));
                  controller.enqueue(generateTarPadding(size));
                }

                controller.enqueue(generateTarFooter());
                controller.close();
              }
            });

            return new Response(stream, {
              headers: {
                "Content-Type": "application/x-tar",
                // RFC 5987: support non-ASCII folder names in attachment filename
                "Content-Disposition": `attachment; filename="${encodeURIComponent(folderName)}.tar"; filename*=UTF-8''${encodeURIComponent(folderName)}.tar`
              }
            });
          }
        }
      }

      const items = (lazyEntries || Array.from(contents || [])).map(item => {
        if (typeof item === "string") {
          // Legacy/Stitching item
          const isDir = item.endsWith("/");
          const fullPath = (canonicalPath === "/" ? "" : canonicalPath) + "/" + item;
          const meta = context.paths.get(fullPath);

          return {
            name: item,
            isDir,
            hash: meta?.hash,
            protocolPath: `neus://${context.domain}${fullPath.replace(/\/+$/, "")}${isDir ? "/" : ""}`
          };
        } else {
            // LazyEntry (DirectoryEntry)
            const isDir = item.type === "directory";
            const prefix = canonicalPath === "/" ? "" : canonicalPath;
            const fullPath = prefix + "/" + item.name;

            return {
                name: item.name + (isDir ? "/" : ""),
                isDir,
                hash: item.hash.replace("sha256:", ""),
                protocolPath: `neus://${context.domain}${fullPath}${isDir ? "/" : ""}`
            };
        }
      }).sort((a, b) => {
          // 1. Reserved: 'mirror' always on top
          if (a.name === "mirror/") return -1;
          if (b.name === "mirror/") return 1;

          // 2. Directories first, then alphabetical
          if (a.isDir && !b.isDir) return -1;
          if (!a.isDir && b.isDir) return 1;
          return a.name.localeCompare(b.name);
      });

      const html = renderExplorer(canonicalPath, items, context.domain);

      return new Response(html, { headers: { "Content-Type": "text/html" } });
    }

  }

  return null;
}

/**
 * Internal helper to resolve the appropriate manifest and internal path for a given virtual path.
 */
function resolveManifestForPath(context: ServerContext, virtualPath: string): { manifest: Manifest | null, internalPath: string } {
  const parts = virtualPath.replace(/^\/+/, "").split("/");

  // 1. Check for mirrored domain namespacing
  if (parts[0] === "mirror" && parts.length >= 2) {
    const domain = parts[1] as string;
    const manifest = context.manifests.get(domain);
    if (manifest) {
      const internalPath = "/" + parts.slice(2).join("/");
      return { manifest, internalPath };
    }
  }

  // 2. Fallback to local manifest
  const localManifest = context.manifests.get(context.domain);
  return { manifest: localManifest || null, internalPath: virtualPath };
}
