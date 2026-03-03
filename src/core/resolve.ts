import { existsSync } from "fs";
import type { BucketIndex, FileMetadata, Manifest, ServerContext } from "../types";
import { calculateFileHash } from "./hash";
import { getPoolPath } from "./storage";
import { walkDir } from "./utils/files";
import { ensureTrailingSlash, getVirtualPathFromUri, joinProtocolPaths, normalizePath, stripBucketPrefix } from "./utils/paths";

/**
 * Resolves a protocol path (e.g., /music/song.mp3) to its file metadata
 * by traversing the sharded Merkle tree.
 *
 * @param manifest - The manifest to resolve the path from.
 * @param path - The protocol path to resolve.
 * @param storageRoot - The root directory of the storage pool.
 * @returns The file metadata if found, null otherwise.
 */
export async function resolveProtocolPath(
  manifest: Manifest,
  path: string,
  storageRoot: string,
): Promise<FileMetadata | null> {
  const normalizedPath = normalizePath(path);
  if (normalizedPath === "") return null;

  // 1. Find the starting bucket (closest match)
  // Logic: Sort by path length descending to find the longest (most specific) prefix match.
  const sortedBuckets = [...manifest.content.buckets].sort((a, b) => b.path.length - a.path.length);

  const bucket = sortedBuckets.find(bucket => {
    const bucketPath = normalizePath(bucket.path);
    return bucketPath === "" || normalizedPath === bucketPath || normalizedPath.startsWith(bucketPath + "/");
  });

  if (!bucket) return null;

  // 2. Initial state: start at the bucket's root index
  let currentHash = bucket.index_hash;
  const pathParts = stripBucketPrefix(normalizedPath, bucket.path)
    .split("/")
    .filter(part => part !== "");

  // 3. Level by level traversal
  const fileEntry = await levelTraversal(pathParts, currentHash, normalizedPath, storageRoot);

  return fileEntry;
}

/**
 * Helper function to traverse the Merkle tree level by level.
 *
 * @param pathParts - The parts of the path to traverse.
 * @param currentHash - The current hash to traverse from.
 * @param normalizedPath - The normalized path to traverse.
 * @param storageRoot - The root directory of the storage pool.
 * @returns The file metadata if found, null otherwise.
 */
async function levelTraversal(
  pathParts: string[],
  currentHash: string,
  normalizedPath: string,
  storageRoot: string
): Promise<FileMetadata | null> {
  for (let i = 0; i < pathParts.length; i++) {
    const part = pathParts[i];
    const isLastPart = (i === pathParts.length - 1);
    const [_, expectedHash] = currentHash.split(":");
    const indexPath = getPoolPath(expectedHash!, storageRoot);
    const indexFile = Bun.file(indexPath);
    if (!(await indexFile.exists())) return null;

    // MERKLE INTEGRITY CHECK: Verify blob matches its content hash
    const actualHash = await calculateFileHash(indexPath);
    if (actualHash !== expectedHash) {
      console.error(`🚨 Merkle Integrity Violation: Expected ${expectedHash}, got ${actualHash}`);
      return null;
    }

    const index: BucketIndex = await indexFile.json();
    const entry = index.entries.find(entry => entry.name === part);

    if (!entry) return null;

    if (isLastPart) {
      if (entry.type !== "file") return null; // Expected a file at the end
      // Map DirectoryEntry back to FileMetadta for the caller
      return {
        path: normalizedPath,
        hash: entry.hash,
        size: entry.size,
        mime_type: entry.mime_type || "application/octet-stream",
        modified: entry.modified,
      };
    }

    if (entry.type !== "directory") return null; // Path continues but hit a file
    currentHash = entry.hash;
  }

  return null;
}
/**
 * Resolves a directory path to its list of entries without recursive crawling.
 *
 * @param manifest - The manifest to resolve from.
 * @param path - The virtual directory path to list.
 * @param storageRoot - The storage pool location.
 * @returns List of entries or null if not found.
 */
export async function resolveDirectoryListing(
  manifest: Manifest,
  path: string,
  storageRoot: string
): Promise<import("../types").DirectoryEntry[] | null> {
  const normalizedPath = normalizePath(path);

  // 1. Find the bucket (closest match)
  const sortedBuckets = [...manifest.content.buckets].sort((a, b) => b.path.length - a.path.length);
  const bucket = sortedBuckets.find(bucket => {
    const bucketPath = normalizePath(bucket.path);
    return bucketPath === "" || normalizedPath === bucketPath || normalizedPath.startsWith(bucketPath + "/");
  });

  if (!bucket) return null;

  // Case A: Root of the bucket
  if (normalizePath(bucket.path) === normalizedPath) {
    const [_, hash] = bucket.index_hash.split(":");
    const indexPath = getPoolPath(hash!, storageRoot);
    if (!await Bun.file(indexPath).exists()) return null;
    const index: BucketIndex = await Bun.file(indexPath).json();
    return index.entries;
  }

  // Case B: Deep subfolder
  const relativePath = stripBucketPrefix(normalizedPath, bucket.path);
  const parts = relativePath.split("/").filter(p => p !== "");
  let currentHash = bucket.index_hash;

  for (const part of parts) {
    const [_, hash] = currentHash.split(":");
    const indexPath = getPoolPath(hash!, storageRoot);
    if (!await Bun.file(indexPath).exists()) return null;

    const index: BucketIndex = await Bun.file(indexPath).json();
    const entry = index.entries.find(e => e.name === part);

    if (!entry || entry.type !== "directory") return null;
    currentHash = entry.hash;
  }

  // Finally load the target folder's index
  const [_, finalHash] = currentHash.split(":");
  const finalPath = getPoolPath(finalHash!, storageRoot);
  const finalIndex: BucketIndex = await Bun.file(finalPath).json();

  // Delta Sync Optimization: Filter entries based on presence in the pool.
  // This ensures that for mirrored domains, the explorer only shows what's physically present.
  const reachableEntries = [];
  for (const entry of finalIndex.entries) {
    const entryHash = entry.hash.replace("sha256:", "");
    if (existsSync(getPoolPath(entryHash, storageRoot))) {
      reachableEntries.push(entry);
    }
  }

  return reachableEntries;
}

/**
 * Resolves all files under a given virtual path prefix.
 * Useful for folder exports and directory listings.
 *
 * @param manifest - The manifest to resolve the path from.
 * @param path - The virtual path prefix to resolve.
 * @param storageRoot - The root directory of the storage pool.
 * @returns An array of objects containing the file metadata and virtual path.
 */
export async function resolveAllByPrefix(
  manifest: Manifest,
  path: string,
  storageRoot: string,
): Promise<{ meta: FileMetadata, virtualPath: string }[]> {
  const results: { meta: FileMetadata, virtualPath: string }[] = [];
  const normalizedSearchPath = normalizePath(path);
  const isRootSearch = normalizePath(path) === "";

  for (const bucket of manifest.content.buckets) {
    const normalizedBucketPath = normalizePath(bucket.path);

    // Case A: Broad Search (e.g. searching "/" while bucket is at "/docs")
    // The entire bucket DAG is traversed starting from its root.
    if (
      isRootSearch ||
      ensureTrailingSlash(normalizedBucketPath).startsWith(ensureTrailingSlash(normalizedSearchPath))) {
      await walkDir(bucket.index_hash, "/" + normalizedBucketPath, storageRoot, results);
    }
    // Case B: Deep Search (e.g. searching "/docs/api" while bucket is at "/docs")
    // Traversal is first performed to the specific sub-folder, followed by a directory walk.
    else if (normalizedSearchPath === normalizedBucketPath || normalizedSearchPath.startsWith(normalizedBucketPath + "/")) {
      const relativePath = stripBucketPrefix(normalizedSearchPath, normalizedBucketPath);
      const parts = relativePath.split("/").filter(part => part !== "");

      let currentHash = bucket.index_hash;
      let foundTarget = true;

      // Traverse to the SPECIFIC folder index
      for (const part of parts) {
        const [_, hash] = currentHash.split(":");
        const indexPath = getPoolPath(hash!, storageRoot);
        const index: BucketIndex = await Bun.file(indexPath).json();

        const entry = index.entries.find(entry => entry.name === part);
        if (entry && entry.type === "directory") {
          currentHash = entry.hash;
        } else if (entry && entry.type === "file" && parts.indexOf(part) === parts.length - 1) {
          // Exact file match at the end of the prefix
          results.push({
            meta: {
              path: "/" + normalizedSearchPath,
              hash: entry.hash,
              size: entry.size,
              mime_type: entry.mime_type || "application/octet-stream",
              modified: entry.modified
            },
            virtualPath: "/" + normalizedSearchPath
          });
          foundTarget = false;
          break;
        } else {
          foundTarget = false;
          break;
        }
      }

      if (foundTarget) {
        await walkDir(currentHash, `/${normalizedSearchPath}`, storageRoot, results);
      }
    }
  }

  return results;
}

/**
 * Safely parses a neus:// URI into its domain and virtual path components.
 *
 * Technical Note: Standard URL parsers treat '#' as a fragment delimiter (client-side
 * anchor). In a web context, everything after '#' is traditionally not sent to the
 * server. This function "re-glues" the fragment back to the path to ensure Neusnet
 * resources with '#' in their name (e.g. "Ticket #123") are resolved correctly as
 * part of the logical path rather than being treated as a UI section.
 *
 * @param uri - The neus:// URI to parse.
 * @returns An object containing the domain and decoded virtual path.
 */
export function parseProtocolUri(uri: string): { domain: string, virtualPath: string } {
  if (!uri.startsWith("neus://")) {
    throw new Error("Invalid protocol. Use neus://");
  }

  // 1. Internal Parsing Hack: Standard URL constructors treat unknown protocols
  // (like neus://) as opaque strings, often failing to extract the hostname.
  // Temporarily use 'http://' to leverage the standard's hierarchical
  // parsing logic in-memory. This involves no network or SSL/TLS overhead.
  const url = new URL(uri.replace("neus://", "http://"));

  const domain = url.hostname;

  // 2. Combine pathname and hash to recapture anything after a '#'
  // In the Neusnet protocol, everything after the domain is part of the path.
  const virtualPath = getVirtualPathFromUri(url);

  return { domain, virtualPath };
}

/**
 * Recurisvely crawls the Merkle-DAG to populate the ServerContext maps.
 *
 * Note: this function mutates the context object, thus void return type.
 *
 * @param currentHash The hash of the current directory index
 * @param virtualPath The virtual path of the current directory
 * @param context The server context to populate
 * @param storageRoot The root directory of the storage
 */
export async function crawlMerkleDag(
  currentHash: string,
  virtualPath: string,
  context: ServerContext,
  storageRoot: string
): Promise<void> {
  const [_, expectedHash] = currentHash.split(":");
  const indexPath = getPoolPath(expectedHash!, storageRoot);
  const indexFile = Bun.file(indexPath);
  if (!(await indexFile.exists())) return;

  // MERKLE INTEGRITY CHECK: Verify blob matches its content hash
  const actualHash = await calculateFileHash(indexPath);
  if (actualHash !== expectedHash) {
    console.warn(`🚨 Merkle Integrity Violation in Context Build: Expected ${expectedHash}, got ${actualHash}`);
    return;
  }

  const index: BucketIndex = await indexFile.json();
  // Root-level directory track
  if (!context.directories.has(virtualPath)) {
    context.directories.set(virtualPath, new Set());
  }
  for (const entry of index.entries) {
    const cleanHash = entry.hash.replace("sha256:", "");
    // Ensure no double slashes and correct leading /
    const absoluteVirtualPath = "/" + joinProtocolPaths(virtualPath, entry.name);
    // Track this entry as a child of the current virtualPath
    // Folders get a trailing slash in the directory map for UI distinction
    const entryName = entry.name + (entry.type === "directory" ? "/" : "");
    context.directories.get(virtualPath)!.add(entryName);
    if (entry.type === "file") {
      // 1. Map by Hash
      context.hashes.set(cleanHash, {
        file_name: entry.name,
        mime_type: entry.mime_type || "application/octet-stream"
      });
      // 2. Map by Path
      context.paths.set(absoluteVirtualPath, {
        hash: cleanHash,
        mime_type: entry.mime_type || "application/octet-stream",
        size: entry.size,
        file_name: entry.name
      });
    } else {
      // 3. RECURSE: It's a directory
      await crawlMerkleDag(entry.hash, absoluteVirtualPath, context, storageRoot);
    }
  }
}
