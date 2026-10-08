import { existsSync } from "fs";
import { mkdir } from "fs/promises";
import { dirname, join, relative } from "path";
import { parsePublicKeyHex, resolveDomainKey } from "../../core/keys";
import { parseProtocolUri } from "../../core/resolve";
import { getPoolPath } from "../../core/storage";
import { normalizePath } from "../../core/utils/paths";
import { downloadBlob, fetchAndVerifyManifest } from "../../core/mirror";
import { copyFileWithProgress } from "../../core/utils/files";
import { sanitizeHash } from "../../core/hash";
import { renderProgressBar, renderSessionProgress } from "../utils/cli";
import type { FileMetadata, Manifest } from "../../types";
import { fail, success, warn } from "../utils/style";

/**
 * Transfers a resource from a remote Neusnet node to the local filesystem.
 *
 * @param uri - The neus:// URI to transfer
 * @param storageRoot - The local storage root
 * @param options - Transfer options
 */
export async function transferAction(
  uri: string,
  storageRoot: string,
  options: {
    output?: string,
    key?: string,
    peer?: string,
    skipVerify?: boolean
  } = {}
) {
  const { domain, virtualPath } = parseProtocolUri(uri);
  const protocolPort = 22123;
  const baseDestination = options.output || "./";
  const targetHost = options.peer || domain;
  const sessionStartTime = Date.now();

  console.log(`📡 Transferring ${uri} -> ${baseDestination} ...`);

  // 1. Resolve Public Key (DNS or Manual Key)
  let publicKey: Uint8Array | undefined;

  if (options.skipVerify) {
    console.log(`⏩ Skipping identity resolution (--skip-verify set)`);
  } else {
    try {
      if (options.key) {
        console.log(`🛡️  Using manually provided identity key.`);
        publicKey = parsePublicKeyHex(options.key);
      } else {
        console.log(`🔍 Resolving identity for ${domain} via DNS...`);
        publicKey = await resolveDomainKey(domain);
      }
    } catch (err) {
      fail(`Identity resolution failed: ${(err as Error).message}`);
      console.log(`💡 Tip: You can bypass DNS by providing the public key manually with --key <hex>`);
      console.log(`    Or skip verification entirely with --skip-verify`);
      process.exit(1);
    }
  }

  // 2. Fetch & Verify Remote Manifest
  let baseUrl = targetHost;
  if (!baseUrl.includes("://")) {
    baseUrl = `http://${baseUrl}`;
  }

  // If the host doesn't already have a port, append the default protocol port
  const urlObj = new URL(baseUrl);
  if (!urlObj.port && !targetHost.includes(":")) {
    urlObj.port = protocolPort.toString();
  }

  let manifest: Manifest;
  try {
    manifest = await fetchAndVerifyManifest(domain, urlObj.origin, publicKey, { skipVerify: options.skipVerify });
  } catch (err) {
    fail(`Manifest rejected: ${(err as Error).message}`);
    if (process.env.NODE_ENV === 'test') throw err;
    process.exit(1);
  }

  if (options.skipVerify) {
    warn(`WARNING: Skipping manifest signature verification (--skip-verify set)`);
  } else {
    success(`Manifest signature verified.`);
  }

  // 4. Resolve & Transfer
  const filesToTransfer: { meta: FileMetadata; virtualPath: string }[] = [];

  const ensureRemoteBlob = async (hash: string, sessionStartTime: number, sessionBytesDone: number) => {
    const cleanHash = sanitizeHash(hash);
    const localPoolPath = getPoolPath(hash, storageRoot);
    
    if (!existsSync(localPoolPath)) {
      await downloadBlob(hash, urlObj.href, storageRoot, {
        onProgress: (p) => renderProgressBar({ ...p, hash }, sessionStartTime, sessionBytesDone)
      });
    }
    return localPoolPath;
  };

  // Traversal & Discovery
  const walkRemoteDir = async (indexHash: string, currentPath: string) => {
    await ensureRemoteBlob(indexHash, sessionStartTime, 0); // 0 during walk
    const { loadBucketIndex } = await import("../../core/storage");
    const index = await loadBucketIndex(indexHash, storageRoot);

    for (const entry of index.entries) {
      const entryPath = join(currentPath, entry.name).replace(/\\/g, "/");
      if (entry.type === "file") {
        filesToTransfer.push({
          meta: {
            path: entryPath,
            hash: entry.hash,
            size: entry.size,
            mime_type: entry.mime_type || "application/octet-stream",
            modified: entry.modified
          },
          virtualPath: entryPath
        });
      } else {
        await walkRemoteDir(entry.hash, entryPath);
      }
    }
  };

  const traverseToPath = async (rootHash: string, parts: string[]): Promise<string | null> => {
    let currentHash = rootHash;
    for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        await ensureRemoteBlob(currentHash, sessionStartTime, 0); // 0 during walk
        const { loadBucketIndex } = await import("../../core/storage");
        const index = await loadBucketIndex(currentHash, storageRoot);
        const entry = index.entries.find(e => e.name === part);

        if (!entry) return null;

        if (i === parts.length - 1) {
            if (entry.type === "file") {
                filesToTransfer.push({
                  meta: {
                    path: virtualPath,
                    hash: entry.hash,
                    size: entry.size,
                    mime_type: entry.mime_type || "application/octet-stream",
                    modified: entry.modified
                  },
                  virtualPath
                });
                return null; // Done
            }
            return entry.hash; // Return folder hash for walking
        }

        if (entry.type !== "directory") return null;
        currentHash = entry.hash;
    }
    return currentHash;
  };

  // 1. Find Bucket
  const normSearchPath = normalizePath(virtualPath);
  const sortedBuckets = [...manifest.content.buckets].sort((a, b) => b.path.length - a.path.length);
  const bucket = sortedBuckets.find(b => {
    const bp = normalizePath(b.path);
    return bp === "" || normSearchPath === bp || normSearchPath.startsWith(bp + "/");
  });

  if (!bucket) {
    fail(`No bucket found for path '${virtualPath}'`);
    process.exit(1);
  }

  // 2. Resolve
  const { stripBucketPrefix } = await import("../../core/utils/paths");
  const relativePath = stripBucketPrefix(normSearchPath, bucket.path);
  const parts = relativePath.split("/").filter(Boolean);

  try {
    if (parts.length === 0) {
        // Root of the bucket
        await walkRemoteDir(bucket.index_hash, bucket.path ? `/${bucket.path}` : "/");
    } else {
        const folderHash = await traverseToPath(bucket.index_hash, parts);
        if (folderHash) {
            await walkRemoteDir(folderHash, `/${normSearchPath}`);
        }
    }
  } catch (err) {
    fail(`Resolution failed: ${(err as Error).message}`);
    process.exit(1);
  }

  if (filesToTransfer.length === 0) {
    fail(`Path '${virtualPath}' not found.`);
    process.exit(1);
  }

  // 5. Download & Extract
  console.log(`🚀 Transferring ${filesToTransfer.length} files...`);

  const pathParts = normSearchPath.split("/").filter(Boolean);
  const parentPath = pathParts.slice(0, -1).join("/");
  
  const totalBytes = filesToTransfer.reduce((sum, f) => sum + f.meta.size, 0);
  let bytesDone = 0;
  let filesDone = 0;

  for (const item of filesToTransfer) {
    const status = {
      currentFile: item.virtualPath,
      filesDone,
      totalFiles: filesToTransfer.length,
      bytesDone,
      totalBytes,
      startTime: sessionStartTime
    };
    renderSessionProgress(status);

    const localPoolPath = await ensureRemoteBlob(item.meta.hash, sessionStartTime, bytesDone);

    // Determine Destination Path
    const itemVirtualPath = normalizePath(item.virtualPath);
    const relPath = parentPath ? relative(parentPath, itemVirtualPath) : itemVirtualPath;
    let targetPath = join(baseDestination, relPath);

    // Write to Disk
    await mkdir(dirname(targetPath), { recursive: true });
    
    // Use the extracted utility to track local extraction progress
    await copyFileWithProgress(localPoolPath, targetPath, (extracted) => {
      renderSessionProgress({ ...status, bytesDone: bytesDone + extracted });
    });
    
    bytesDone += item.meta.size;
    filesDone++;
    
    // Clear progress line and print success
    process.stdout.write("\r\x1b[K"); // Clear the current progress line
    success(`${item.virtualPath} -> ${targetPath}`);
  }

  process.stdout.write("\n");
  console.log(`✨ Transfer complete!`);
}
