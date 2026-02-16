import { getPoolPath } from "../core/storage";
import type { ServerContext } from "../types";

export async function handleProtocolRequest(
  url: URL,
  context: ServerContext,
  storageRoot: string
): Promise<Response | null>  {

  // 1. Endpoint: /.well-known/neusnet.manifest.json
  if (url.pathname === "/.well-known/neusnet.manifest.json") {
    const file = Bun.file(`${storageRoot}/neusnet.manifest.json`);
    if (!(await file.exists())) return new Response("File not found", {status: 404});

    return new Response(file, {
      headers: {"Content-Type": "application/json"},
      status: 200
    });
  }

  // 2. Endpoint: /neus/sha256/:hash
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
        "Content-Disposition": `inline; filename="${fileName}"`
      },
      status: 200
    });
  }

  return null;
}