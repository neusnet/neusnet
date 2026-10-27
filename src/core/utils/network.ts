/**
 * Protocol Utility: Network Helpers
 * --------------------------------
 * Shared logic for range requests, status code mapping, and bandwidth control.
 */

import type { BunFile } from "bun";
import { join } from "path";
import type { Manifest, RangeInfo, ServerContext } from "../../types";
import { DEFAULT_MIME_TYPE, MANIFEST_FILENAME, MANIFEST_RELAY_HEADER } from "../constants";
import { getPoolPath } from "./sharding";

/**
 * Parses an HTTP Range header and calculates the byte offsets.
 *
 * @param rangeHeader The raw 'Range' header value (e.g., 'bytes=0-1024')
 * @param totalSize The total size of the file in bytes.
 * @returns RangeInfo if valid, otherwise null.
 */
export function parseRange(
  rangeHeader: string,
  totalSize: number,
): RangeInfo | null {
  if (!rangeHeader.startsWith("bytes")) {
    return null;
  }

  const match = rangeHeader.match(/^bytes=(\d+)-(\d+)?$/);
  if (!match) return null;

  const [_, startStr, endStr] = match;
  // First byte of the range (inclusive)
  const start = parseInt(startStr!, 10);
  // Last byte of the range (inclusive), default to last byte of file
  const rawEnd = endStr ? parseInt(endStr, 10) : totalSize - 1;
   // Final end byte, capped to the file boundaries
  const end = Math.min(rawEnd, totalSize - 1);

    // Start must be within boundaries
  if (isNaN(start) || start < 0 || start >= totalSize) return null;

  return {
    start,
    end,
    length: end - start + 1,
    contentRange: `bytes ${start}-${end}/${totalSize}`
  };
}

/**
 * Helper function to respond with the manifest file.
 *
 * @param storageRoot The root directory of the storage pool.
 * @returns A Response object containing the manifest file.
 */
export async function respondWithManifest(
  storageRoot: string,
) {
  const file = Bun.file(`${storageRoot}/neusnet.manifest.json`);
  if (!(await file.exists())) return null;

  return new Response(file, {
    headers: { "Content-Type": "application/json" },
    status: 200
  });
}

const DOMAIN_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/**
 * Relays the signed manifest of any domain this node carries: its own, or one
 * it mirrors. Safe because clients verify it against the requested domain's key.
 *
 * @param storageRoot The root directory of the storage pool.
 * @param rawDomain The domain taken from the request path (not decoded).
 * @returns The manifest, 400 for an invalid domain, or 404 when not carried.
 */
export async function respondWithDomainManifest(
  storageRoot: string,
  rawDomain: string,
): Promise<Response> {
  const relayHeaders = { [MANIFEST_RELAY_HEADER]: "1" };
  const domain = rawDomain.toLowerCase();

  // Validated before any disk access: blocks traversal like `..%2F..%2Fetc`
  if (domain.length > 253 || !DOMAIN_PATTERN.test(domain)) {
    return new Response("Invalid domain", { status: 400, headers: relayHeaders });
  }

  const candidates = [
    join(storageRoot, MANIFEST_FILENAME),
    join(storageRoot, "mirror", domain, MANIFEST_FILENAME),
  ];

  for (const path of candidates) {
    const file = Bun.file(path);
    if (!(await file.exists())) continue;

    // Read from disk on every request: the daemon context is built once at
    // startup and would go stale after a republish or re-mirror.
    const text = await file.text();
    let manifest: Manifest;
    try {
      manifest = JSON.parse(text);
    } catch {
      continue;
    }
    if (manifest.domain !== domain) continue;

    return new Response(text, {
      headers: { "Content-Type": "application/json", ...relayHeaders },
      status: 200
    });
  }

  return new Response("Not found", { status: 404, headers: relayHeaders });
}

/**
 * Helper function to respond with a file.
 *
 * @param request The HTTP request.
 * @param file The file to respond with.
 * @param metadata Metadata about the file.
 * @param options Additional options for the response.
 * @returns A Response object containing the file.
 */
export async function respondWithFile(
  request: Request,
  file: BunFile,
  metadata: { mimeType: string; fileName: string; disposition: "inline" | "attachment" },
  options: { csp?: string } = {}
): Promise<Response> {
  const rangeHeader = request.headers.get("Range");

  // 1. Common Headers
  const commonHeaders: Record<string, string> = {
    "Content-Type": metadata.mimeType,
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": `${metadata.disposition}; filename="${encodeURIComponent(metadata.fileName)}"; filename*=UTF-8''${encodeURIComponent(metadata.fileName)}`
  };

  if (options.csp) {
    commonHeaders["Content-Security-Policy"] = options.csp;
  }

  // 2. Handle Range Request (206)
  if (rangeHeader) {
    const range = parseRange(rangeHeader, file.size);
    if (range) {
      return new Response(file.slice(range.start, range.end + 1).stream(), {
        status: 206,
        headers: {
          ...commonHeaders,
          "Content-Range": range.contentRange,
          "Content-Length": range.length.toString(),
        }
      });
    } else {
      return new Response("Requested Range Not Satisfiable", {
        status: 416,
        headers: { "Content-Range": `bytes */${file.size}` }
      });
    }
  }

  // 3. Handle Full Request (200)
  return new Response(file.stream(), {
    status: 200,
    headers: {
      ...commonHeaders,
      "Content-Length": file.size.toString(),
    }
  });

}

/**
 * Protocol-aware helper to resolve a hash from a URL and serve the blob.
 * Used by the /neus/sha256/:hash endpoint.
 *
 * @param request The HTTP request.
 * @param url The URL of the request.
 * @param context The server context.
 * @param storageRoot The root directory of the storage pool.
 * @returns A Response object containing the blob file.
 */
export async function respondWithBlob(
  request: Request,
  url: URL,
  context: ServerContext,
  storageRoot: string
) {
  // 1. Resolve Hash
  const hash = url.pathname.split("/").pop();
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) {
    return new Response("Invalid hash format.", { status: 400 });
  }

  // 2. Find File
  const poolPath = getPoolPath(hash, storageRoot);
  const file = Bun.file(poolPath);
  if (!(await file.exists())) return null;

  // 3. Resolve Metadata
  const meta = context.hashes.get(hash);
  const mimeType = meta?.mime_type || DEFAULT_MIME_TYPE;
  const fileName = meta?.file_name || "download";

  // 4. Delegate to the generic file responder
  return respondWithFile(request, file, {
    mimeType,
    fileName,
    disposition: "attachment"
  }, {
    csp: "default-src 'none'; style-src 'none'; script-src 'none';"
  });
}