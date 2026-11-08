import { MANIFEST_PATH, MANIFEST_RELAY_PREFIX, MANIFEST_RELAY_SUFFIX, NODE_DESCRIPTOR_PATH } from "../core/constants";
import { blobMountPrefix, respondWithBlob, respondWithDomainManifest, respondWithManifest, respondWithNodeDescriptor } from "../core/utils/network";
import type { ServerContext } from "../types";

export async function handleProtocolRequest(
  request: Request,
  context: ServerContext,
  storageRoot: string
): Promise<Response | null> {
  const url = new URL(request.url);

  // 1. Endpoint: /.well-known/neusnet/manifest.json
  if (url.pathname === MANIFEST_PATH) {
    return respondWithManifest(storageRoot);
  }

  // 2. Endpoint: /.well-known/neusnet/domains/:domain/manifest.json (manifest relay)
  if (url.pathname.startsWith(MANIFEST_RELAY_PREFIX) && url.pathname.endsWith(MANIFEST_RELAY_SUFFIX)) {
    const domain = url.pathname.slice(MANIFEST_RELAY_PREFIX.length, -MANIFEST_RELAY_SUFFIX.length);
    return respondWithDomainManifest(storageRoot, domain);
  }

  // 3. Endpoint: /.well-known/neusnet/node.json (announces where the blobs are)
  if (url.pathname === NODE_DESCRIPTOR_PATH) {
    return respondWithNodeDescriptor(storageRoot, context);
  }

  // 4. Endpoint: the announced blob path (default /neus/sha256/:hash); an off-host template mounts nothing
  const blobPrefix = blobMountPrefix(context.blobsTemplate);
  if (blobPrefix && url.pathname.startsWith(blobPrefix)) {
    return respondWithBlob(request, url, context, storageRoot);
  }

  return null;
}