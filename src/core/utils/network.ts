/**
 * Protocol Utility: Network Helpers
 * --------------------------------
 * Shared logic for range requests, status code mapping, and bandwidth control.
 */

import type { BunFile } from "bun";
import { join } from "path";
import type { Manifest, RangeInfo, ServerContext } from "../../types";
// Blob templates look like "/neus/sha256/{hash}" (mounted by this node) or "https://cdn.example/b/{hash}" (hosted elsewhere)
import { BLOB_HASH_PLACEHOLDER, DEFAULT_BLOBS_TEMPLATE, DEFAULT_MIME_TYPE, MANIFEST_FILENAME, SPEC_VERSION } from "../constants";
import { calculateHash } from "../hash";
import { getPoolPath } from "./sharding";

// Blobs are addressed by their hash, so a URL never changes meaning: caches may keep it forever
const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";
// Manifests and the descriptor change on republish: short freshness, then a conditional request
const REVALIDATE_CACHE = "public, max-age=60";

/**
 * Whether the request's If-None-Match already names this ETag (weak or strong, or `*`).
 *
 * @param request The HTTP request.
 * @param etag The quoted ETag of the current representation.
 */
export function matchesEtag(request: Request, etag: string): boolean {
  const header = request.headers.get("If-None-Match");
  if (!header) return false;
  return header.split(",").some(tag => {
    const candidate = tag.trim().replace(/^W\//, "");
    return candidate === "*" || candidate === etag;
  });
}

/**
 * Responds with a small JSON document that can change: short max-age, an ETag
 * of the body, and 304 when the client already holds that exact body.
 */
function respondWithRevalidatedJson(request: Request, body: string): Response {
  const etag = `"${calculateHash(new TextEncoder().encode(body))}"`;
  const headers = { "Cache-Control": REVALIDATE_CACHE, ETag: etag };

  if (matchesEtag(request, etag)) return new Response(null, { status: 304, headers });
  return new Response(body, { status: 200, headers: { ...headers, "Content-Type": "application/json" } });
}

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
 * Validates the blob location a node announces and mounts.
 *
 * @param raw The configured template (NEUS_BLOBS_PATH), or undefined for the default.
 * @returns The template: `/path/{hash}` (mounted by the daemon) or an absolute http(s) URL template (announced only).
 * @throws If the template has no single `{hash}`, or a path template doesn't end with it.
 */
export function parseBlobsTemplate(raw?: string): string {
  const template = raw?.trim() || DEFAULT_BLOBS_TEMPLATE;
  const invalid = (why: string) => new Error(`Invalid NEUS_BLOBS_PATH "${template}": ${why}`);

  if (template.split(BLOB_HASH_PLACEHOLDER).length !== 2) throw invalid(`needs exactly one ${BLOB_HASH_PLACEHOLDER}`);
  if (/^https?:\/\//.test(template)) return template;
  if (!template.startsWith("/")) throw invalid("must start with / or be an http(s) URL");
  if (!template.endsWith(BLOB_HASH_PLACEHOLDER)) throw invalid(`must end with ${BLOB_HASH_PLACEHOLDER}`);
  return template;
}

/**
 * The path prefix the daemon mounts blobs under, or null when the template
 * points at another host (the operator serves the blobs there).
 */
export function blobMountPrefix(template: string): string | null {
  return template.startsWith("/") ? template.slice(0, -BLOB_HASH_PLACEHOLDER.length) : null;
}

/**
 * Serves the node descriptor: where this node's blobs are, and which domain it
 * publishes. Unsigned on purpose: blobs verify by hash, manifests against DNS.
 *
 * @param request The HTTP request.
 * @param storageRoot The root directory of the storage pool.
 * @param context The server context.
 */
export async function respondWithNodeDescriptor(request: Request, storageRoot: string, context: ServerContext): Promise<Response> {
  const descriptor: Record<string, string> = { spec_version: SPEC_VERSION };

  // Read from disk like the relay: a pure mirror has no own manifest and omits `domain`
  const file = Bun.file(join(storageRoot, MANIFEST_FILENAME));
  if (await file.exists()) {
    try {
      const manifest: Manifest = await file.json();
      if (manifest.domain) descriptor.domain = manifest.domain;
    } catch {
      // unreadable own manifest: announce no domain
    }
  }
  descriptor.blobs = context.blobsTemplate;

  return respondWithRevalidatedJson(request, JSON.stringify(descriptor));
}

const DOMAIN_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/**
 * Relays the signed manifest of any domain this node carries: its own, or one
 * it mirrors. Safe because clients verify it against the requested domain's key.
 *
 * @param request The HTTP request.
 * @param storageRoot The root directory of the storage pool.
 * @param rawDomain The domain taken from the request path (not decoded).
 * @returns The manifest, or 404 when the domain is not carried or not in canonical form.
 */
export async function respondWithDomainManifest(
  request: Request,
  storageRoot: string,
  rawDomain: string,
): Promise<Response> {
  // Only the canonical form is a valid segment (lowercase A-label, no trailing dot), so one
  // domain has one URL. Checked before any disk access: it also blocks traversal like `..%2F..%2Fetc`.
  const domain = rawDomain;
  if (domain.length > 253 || !DOMAIN_PATTERN.test(domain)) {
    return new Response("Not found", { status: 404 });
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

    return respondWithRevalidatedJson(request, text);
  }

  return new Response("Not found", { status: 404 });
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
  options: { csp?: string; headers?: Record<string, string> } = {}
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

  Object.assign(commonHeaders, options.headers);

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

  // 3. Conditional request: the hash is the ETag, so a match needs no body
  const cacheHeaders = { "Cache-Control": IMMUTABLE_CACHE, ETag: `"${hash.toLowerCase()}"` };
  if (matchesEtag(request, cacheHeaders.ETag)) {
    return new Response(null, { status: 304, headers: cacheHeaders });
  }

  // 4. Resolve Metadata
  const meta = context.hashes.get(hash);
  const mimeType = meta?.mime_type || DEFAULT_MIME_TYPE;
  const fileName = meta?.file_name || "download";

  // 5. Delegate to the generic file responder
  return respondWithFile(request, file, {
    mimeType,
    fileName,
    disposition: "attachment"
  }, {
    csp: "default-src 'none'; style-src 'none'; script-src 'none';",
    headers: cacheHeaders
  });
}