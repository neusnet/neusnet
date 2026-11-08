import { MANIFEST_RELAY_PREFIX, MANIFEST_RELAY_SUFFIX, NODE_DESCRIPTOR_PATH } from "../core/constants";
import { blobMountPrefix, respondWithBlob, respondWithDomainManifest, respondWithNodeDescriptor } from "../core/utils/network";
import type { ServerContext } from "../types";

// Everything the protocol serves is public, and CORS lets a plain web page fetch and verify it
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges, ETag",
};
const PREFLIGHT_HEADERS = {
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Range, If-None-Match",
  "Access-Control-Max-Age": "86400",
};

/** Adds the public CORS headers to a protocol response. */
export function withCors(response: Response): Response {
  for (const [name, value] of Object.entries(CORS_HEADERS)) response.headers.set(name, value);
  return response;
}

export async function handleProtocolRequest(
  request: Request,
  context: ServerContext,
  storageRoot: string
): Promise<Response | null> {
  const url = new URL(request.url);
  const route = matchProtocolRoute(request, url, context, storageRoot);
  if (!route) return null;

  // Preflight (a browser sending Range or If-None-Match): answered for protocol URLs only
  if (request.method === "OPTIONS") {
    return withCors(new Response(null, { status: 204, headers: PREFLIGHT_HEADERS }));
  }

  const response = await route();
  return response && withCors(response);
}

/** The responder for this URL, or null when it isn't a protocol endpoint. */
function matchProtocolRoute(
  request: Request,
  url: URL,
  context: ServerContext,
  storageRoot: string
): (() => Promise<Response | null>) | null {
  // 1. Endpoint: /.well-known/neusnet/domains/:domain/manifest.json (manifest relay)
  if (url.pathname.startsWith(MANIFEST_RELAY_PREFIX) && url.pathname.endsWith(MANIFEST_RELAY_SUFFIX)) {
    const domain = url.pathname.slice(MANIFEST_RELAY_PREFIX.length, -MANIFEST_RELAY_SUFFIX.length);
    return () => respondWithDomainManifest(request, storageRoot, domain);
  }

  // 2. Endpoint: /.well-known/neusnet/node.json (announces where the blobs are)
  if (url.pathname === NODE_DESCRIPTOR_PATH) {
    return () => respondWithNodeDescriptor(request, storageRoot, context);
  }

  // 3. Endpoint: the announced blob path (default /neus/sha256/:hash); an off-host template mounts nothing
  const blobPrefix = blobMountPrefix(context.blobsTemplate);
  if (blobPrefix && url.pathname.startsWith(blobPrefix)) {
    return async () => respondWithBlob(request, url, context, storageRoot);
  }

  return null;
}
