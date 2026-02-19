import { getPoolPath } from "../core/storage";
import type { ServerContext } from "../types";
import { renderDashboard } from "./templates/dashboard.template";
import { renderExplorer } from "./templates/explorer.template";

export async function handleGatewayRequest(
  request: Request,
  context: ServerContext,
  storageRoot: string
): Promise<Response | null>  {
  const url = new URL(request.url);

  // 1. Handle the root (node dashboard)
  if (url.pathname === "/") {
      const html = renderDashboard(context);

      return new Response(html, {headers: {"Content-Type": "text/html"}});
  }

  // 2. The /neus Gateway
  if (url.pathname.startsWith("/neus/")) {
    // Strip '/neus' to get the virual path
    // e.g. /neus/images/cat.jpg -> /images/cat.jpg
    let virtualPath = url.pathname.slice(5);
    if (virtualPath === "") virtualPath = "/";

    // Smart Resolver (Gateway)
    const decodedPath = decodeURIComponent(virtualPath);
    const canonicalPath = (decodedPath.endsWith("/") && decodedPath !== "/")
      ? decodedPath.slice(0, -1)
      : decodedPath;
    const pathMeta = context.paths.get(decodedPath) || context.paths.get(canonicalPath);

    if (pathMeta) {
      const poolPath = getPoolPath(pathMeta.hash, storageRoot);
      const file = Bun.file(poolPath);
      if (await file.exists()) {
        return new Response(file, {
          headers: { "Content-Type": pathMeta.mime_type },
          status: 200
        })
      }
    }

    // 3. Directory explorer
    const contents = context.directories.get(canonicalPath);
    if (contents || canonicalPath === "/") {
      if (!url.pathname.endsWith("/")) {
        return Response.redirect(url.href + "/", 301);
      }

      // --- Folder Download Feature ---
      if (url.searchParams.get("download") === "1") {
        const { resolveProtocolPrefix } = await import("../core/resolve");
        const { loadManifest } = await import("../core/manifest");
        const manifestPath = `${storageRoot}/neusnet.manifest.json`;
        const manifest = await loadManifest(manifestPath, context.domain);

        if (manifest) {
          const files = await resolveProtocolPrefix(manifest, decodedPath, storageRoot);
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

                  const name = item.virtualPath.replace(new RegExp(`^/` + (canonicalPath === "/" ? "" : canonicalPath).replace(/^\//, "") + `/?`), "");
                  const header = generateTarHeader(name, size);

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
                "Content-Disposition": `attachment; filename="${folderName}.tar"`
              }
            });
          }
        }
      }

      const items = Array.from(contents || []).sort().map(item => {
          const isDir = item.endsWith("/");
          const fullPath = (canonicalPath === "/" ? "" : canonicalPath) + "/" + item;

          if (isDir) {
            return {
              name: item,
              protocolPath: `neus://${context.domain}${fullPath.replace(/\/+$/, "")}`
            };
          }

          // If it's a file, find its hash and full path
          const meta = context.paths.get(fullPath);

          return {
            name: item,
            hash: meta?.hash,
            protocolPath: `neus://${context.domain}${fullPath}`
          };
      });

      const html = renderExplorer(decodedPath, items, context.domain);

      return new Response(html, {headers: {"Content-Type": "text/html"}});
    }

    // 4. Implement the Unpublish Route (New!)
    if (url.pathname === "/neus/unpublish" && request.method === "DELETE") {
      try {
        const { uri } = (await request.json()) as { uri: string };
        const { unpublishAction } = await import("../cli/unpublish/unpublish");

        const success = await unpublishAction(uri, storageRoot);

        return success
          ? new Response("OK", { status: 200 })
          : new Response("Resource not found", { status: 404 });
      } catch (err) {
        return new Response((err as Error).message, { status: 500 });
      }
    }
  }

  return null;
}