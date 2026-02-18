import { getPoolPath } from "../core/storage";
import type { ServerContext } from "../types";
import { renderDashboard } from "./templates/dashboard.template";
import { renderExplorer } from "./templates/explorer.template";

export async function handleGatewayRequest(
  url: URL,
  context: ServerContext,
  storageRoot: string
): Promise<Response | null>  {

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

    //  Directory explorer
    const contents = context.directories.get(canonicalPath);
    if (contents || canonicalPath === "/") {
      if (!url.pathname.endsWith("/")) {
        return Response.redirect(url.href + "/", 301);
      }

      const items = Array.from(contents || []).sort().map(item => {
          const isDir = item.endsWith("/");
          if (isDir) return { name: item };

          // If it's a file, find its hash and full path
          const fullPath = (canonicalPath === "/" ? "" : canonicalPath) + "/" + item;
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
  }

  return null;
}