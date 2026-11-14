import { MANIFEST_FILENAME } from "../core/constants";
import { resolveDirectoryListing, resolveProtocolPath } from "../core/resolve";
import { getPoolPath } from "../core/storage";
import { respondWithFile } from "../core/utils/network";
import { getCanonicalPath, getVirtualPathFromUri } from "../core/utils/paths";
import type { DirectoryEntry, ExplorerItem, Manifest, PathMeta, ServerContext } from "../types";
import { renderDashboard } from "./templates/dashboard.template";
import { renderError } from "./templates/error.template";
import { renderExplorer } from "./templates/explorer.template";

/**
 * Renders the node dashboard at /dashboard/.
 */
function handleDashboard(context: ServerContext): Response {
  const html = renderDashboard(context);
  return new Response(html, { headers: { "Content-Type": "text/html" } });
}

/**
 * Resolves file metadata for a given canonical path.
 * Checks the context cache first, then falls back to lazy Merkle traversal.
 *
 * @returns The resolved metadata, an error Response, or null if not found.
 */
async function resolveFileMeta(
  context: ServerContext,
  canonicalPath: string,
  storageRoot: string
): Promise<{ meta: PathMeta | null; error: Response | null }> {
  const cached = context.paths.get(canonicalPath);
  if (cached) return { meta: cached, error: null };

  const resolution = resolveManifestForPath(context, canonicalPath);
  if (!resolution.manifest) return { meta: null, error: null };

  try {
    const resolved = await resolveProtocolPath(resolution.manifest, resolution.internalPath, storageRoot);
    if (!resolved) return { meta: null, error: null };

    return {
      meta: {
        hash: resolved.hash.replace("sha256:", ""),
        mime_type: resolved.mime_type,
        size: resolved.size,
        file_name: resolved.path.split("/").pop()!
      },
      error: null
    };
  } catch (err: any) {
    return {
      meta: null,
      error: new Response(
        renderError("Data Inconsistency", "Could not resolve file path.", err.message, context.domain),
        { status: 500, headers: { "Content-Type": "text/html" } }
      )
    };
  }
}

/**
 * Serves a file blob from the pool when metadata is available.
 *
 * @returns A Response if the file exists in the pool, null otherwise.
 */
async function serveFile(
  request: Request,
  meta: PathMeta,
  storageRoot: string
): Promise<Response | null> {
  const poolPath = getPoolPath(meta.hash, storageRoot);
  const file = Bun.file(poolPath);
  if (!(await file.exists())) return null;

  return respondWithFile(request, file, {
    mimeType: meta.mime_type,
    fileName: meta.file_name,
    disposition: "inline" // gateway/dashboard (previews)
  });
}

/**
 * Resolves directory contents for a given canonical path.
 * Checks the context cache first, then falls back to lazy Merkle listing.
 *
 * @returns Contents, lazy entries, an error Response, or null values if not found.
 */
async function resolveDirectory(
  context: ServerContext,
  canonicalPath: string,
  storageRoot: string
): Promise<{ contents: Set<string> | undefined; lazyEntries: DirectoryEntry[] | null; error: Response | null }> {
  const contents = context.directories.get(canonicalPath);
  if (contents && contents.size > 0) {
    return { contents, lazyEntries: null, error: null };
  }

  const resolution = resolveManifestForPath(context, canonicalPath);
  if (!resolution.manifest) {
    return { contents, lazyEntries: null, error: null };
  }

  try {
    const entries = await resolveDirectoryListing(resolution.manifest, resolution.internalPath, storageRoot);
    return { contents, lazyEntries: entries, error: null };
  } catch (err: any) {
    return {
      contents: undefined,
      lazyEntries: null,
      error: new Response(
        renderError("Merkle Tree Broken", "A required shard is missing from the local pool.", err.message, context.domain),
        { status: 500, headers: { "Content-Type": "text/html" } }
      )
    };
  }
}

/**
 * Streams all files under a canonical path as a USTAR TAR archive.
 *
 * @returns A streaming TAR Response, or null if no files are found.
 */
async function handleFolderDownload(
  canonicalPath: string,
  context: ServerContext,
  storageRoot: string
): Promise<Response | null> {
  const { resolveAllByPrefix } = await import("../core/resolve");
  const { loadManifest } = await import("../core/manifest");
  const manifestPath = `${storageRoot}/${MANIFEST_FILENAME}`;
  const manifest = await loadManifest(manifestPath, context.domain);

  if (!manifest) return null;

  const files = await resolveAllByPrefix(manifest, canonicalPath, storageRoot);
  if (files.length === 0) return null;

  const folderName = canonicalPath.split("/").pop()! || "root";

  const { generateTarHeader, generateTarPadding, generateTarFooter } = await import("../core/utils/tar");

  // One file at a time, streamed from disk: a folder is never held in memory.
  async function* tarChunks() {
    for (const item of files) {
      const file = Bun.file(getPoolPath(item.meta.hash.replace("sha256:", ""), storageRoot));
      const size = file.size;

      // Remove the root path from the virtual path to get the content path.
      const relativePath = canonicalPath.split("/").slice(1).join("/");
      const contentPath = item.virtualPath.split(relativePath).splice(1).join("/");
      const cleanContentPath = contentPath.replace(/^\//, "");

      yield generateTarHeader(cleanContentPath, size);
      for await (const chunk of file.stream()) yield chunk;
      yield generateTarPadding(size);
    }
    yield generateTarFooter();
  }

  // pull() only runs when the client has drained the queue, so a slow client holds back the disk reads.
  const chunks = tarChunks();
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await chunks.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    async cancel() {
      await chunks.return(undefined);
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-tar",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(folderName)}.tar"; filename*=UTF-8''${encodeURIComponent(folderName)}.tar`
    }
  });
}

/**
 * Maps directory contents or lazy entries to explorer items and renders the explorer UI.
 */
function renderDirectory(
  canonicalPath: string,
  context: ServerContext,
  contents: Set<string> | undefined,
  lazyEntries: DirectoryEntry[] | null
): Response {
  const items: ExplorerItem[] = (lazyEntries || Array.from(contents || [])).map(item => {
    if (typeof item === "string") {
      const isDir = item.endsWith("/");
      const fullPath = (canonicalPath === "/" ? "" : canonicalPath) + "/" + item;
      const meta = context.paths.get(fullPath);

      return {
        name: item,
        isDir,
        hash: meta?.hash,
        mime_type: meta?.mime_type,
        protocolPath: `neus://${context.domain}${fullPath.replace(/\/+$/, "")}${isDir ? "/" : ""}`
      };
    } else {
      const isDir = item.type === "directory";
      const prefix = canonicalPath === "/" ? "" : canonicalPath;
      const fullPath = prefix + "/" + item.name;

      return {
        name: item.name + (isDir ? "/" : ""),
        isDir,
        hash: item.hash.replace("sha256:", ""),
        mime_type: item.mime_type,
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

// ---------------------------------------------------------------------------
// Main request dispatcher
// ---------------------------------------------------------------------------

export async function handleGatewayRequest(
  request: Request,
  context: ServerContext,
  storageRoot: string
): Promise<Response | null> {
  const url = new URL(request.url);

  // 1. Dashboard — never "/", so the domain root stays free for another server
  if (url.pathname === "/dashboard") return Response.redirect(url.href + "/", 301);
  if (url.pathname === "/dashboard/") return handleDashboard(context);

  // 2. /neus/ namespace only
  if (!url.pathname.startsWith("/neus/")) return null;

  const virtualPath = getVirtualPathFromUri(url);
  const canonicalPath = getCanonicalPath(virtualPath);

  // 3. File resolution (cache → lazy Merkle traversal)
  const { meta, error: fileError } = await resolveFileMeta(context, canonicalPath, storageRoot);
  if (fileError) return fileError;
  if (meta) {
    const fileResponse = await serveFile(request, meta, storageRoot);
    if (fileResponse) return fileResponse;
  }

  // 4. Directory resolution (cache → lazy listing)
  const { contents, lazyEntries, error: dirError } = await resolveDirectory(context, canonicalPath, storageRoot);
  if (dirError) return dirError;

  if (contents || lazyEntries || canonicalPath === "/") {
    // Enforce trailing slash for directory URLs
    if (!url.pathname.endsWith("/")) return Response.redirect(url.href + "/", 301);

    // Folder download
    if (url.searchParams.get("download") === "1") {
      const downloadResponse = await handleFolderDownload(canonicalPath, context, storageRoot);
      if (downloadResponse) return downloadResponse;
    }

    // Directory explorer
    return renderDirectory(canonicalPath, context, contents, lazyEntries);
  }

  return null;
}

// ---------------------------------------------------------------------------
// Private resolver utility
// ---------------------------------------------------------------------------

/**
 * Resolves the appropriate manifest and internal path for a given virtual path.
 * Mirrors under /mirror/<domain>/ are mapped to their respective manifests.
 */
function resolveManifestForPath(
  context: ServerContext,
  virtualPath: string
): { manifest: Manifest | null; internalPath: string } {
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
