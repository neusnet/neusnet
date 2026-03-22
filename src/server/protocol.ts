import { MANIFEST_PATH } from "../core/constants";
import { respondWithBlob, respondWithManifest } from "../core/utils/network";
import type { ServerContext } from "../types";

export async function handleProtocolRequest(
  request: Request,
  context: ServerContext,
  storageRoot: string
): Promise<Response | null> {
  const url = new URL(request.url);

  // 1. Endpoint: /.well-known/neusnet.manifest.json
  if (url.pathname === MANIFEST_PATH) {
    return respondWithManifest(storageRoot);
  }

  // 2. Endpoint: /neus/sha256/:hash
  if (url.pathname.startsWith("/neus/sha256")) {
    return respondWithBlob(request, url, context, storageRoot);
  }

  return null;
}