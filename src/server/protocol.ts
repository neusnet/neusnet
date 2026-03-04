import { getPoolPath } from "../core/storage";
import type { ServerContext } from "../types";
import { MANIFEST_PATH, DEFAULT_MIME_TYPE } from "../core/constants";

export async function handleProtocolRequest(
  url: URL,
  context: ServerContext,
  storageRoot: string
): Promise<Response | null> {

  // 1. Endpoint: /.well-known/neusnet.manifest.json
  if (url.pathname === MANIFEST_PATH) {
    const file = Bun.file(`${storageRoot}/neusnet.manifest.json`);
    if (!(await file.exists())) return null;

    return new Response(file, {
      headers: { "Content-Type": "application/json" },
      status: 200
    });
  }

  // 2. Endpoint: /neus/sha256/:hash
  if (url.pathname.startsWith("/neus/sha256")) {
    // SECURITY: Strictly permit only 64-character SHA-256 hex strings.
    const parts = url.pathname.split("/");
    const hash = parts.pop();
    if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) {
      return new Response("Invalid or missing hash format. Expected 64-character hex.", { status: 400 });
    }

    const poolPath = getPoolPath(hash, storageRoot);
    const file = Bun.file(poolPath);
    if (!(await file.exists())) return null;

    const meta = context.hashes.get(hash);
    const contentType = meta?.mime_type || DEFAULT_MIME_TYPE;
    const file_name = meta?.file_name || "download";

    return new Response(file.stream(), {
      headers: {
        "Content-Type": contentType,
        // SECURITY: Prevents browsers from sniffing MIME types and executing blobs as JS
        "X-Content-Type-Options": "nosniff",
        // SECURITY: Strictly no execution of JS/CSS within the context of the blob
        "Content-Security-Policy": "default-src 'none'; style-src 'none'; script-src 'none';",
        // SECURITY: Force download ("attachment") rather than "inline" to prevent XSS execution if served as HTML
        "Content-Disposition": `attachment; filename="${encodeURIComponent(file_name)}"; filename*=UTF-8''${encodeURIComponent(file_name)}`
      },
      status: 200
    });
  }

  return null;
}
