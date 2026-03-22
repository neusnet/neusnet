import { resolveTxt } from "dns/promises";
import { existsSync } from "fs";
import { mkdir } from "fs/promises";
import { dirname, join, relative } from "path";
import { MANIFEST_PATH } from "../../core/constants";
import { verifySignature } from "../../core/keys";
import { canonicalStringify } from "../../core/manifest";
import { parseProtocolUri } from "../../core/resolve";
import { getPoolPath } from "../../core/storage";
import { normalizePath } from "../../core/utils/paths";
import { downloadBlob } from "../../core/mirror";
import { copyFileWithProgress } from "../../core/utils/files";
import { sanitizeHash } from "../../core/hash";
import { renderProgressBar, renderSessionProgress } from "../utils/cli";
import type { FileMetadata, Manifest } from "../../types";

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
  let publicKeyHex: string | undefined = options.key;
  let publicKey: Uint8Array = new Uint8Array(32); // Default dummy

  if (options.skipVerify) {
    console.log(`⏩ Skipping identity resolution (--skip-verify set)`);
  } else if (publicKeyHex) {
    console.log(`🛡️  Using manually provided identity key.`);
    publicKey = new Uint8Array(Buffer.from(publicKeyHex, 'hex'));
  } else {
    console.log(`🔍 Resolving identity for ${domain} via DNS...`);
    try {
      const records = await resolveTxt(`_neusnet.${domain}`);
      const flatRecords = records.flat();
      const keyRecord = flatRecords.find(r => r.startsWith("v=neus1; k="));

      if (!keyRecord) {
        throw new Error(`No Neusnet identity record found for ${domain}.`);
      }
      const parts = keyRecord.split("k=");
      if (parts.length < 2) {
        throw new Error(`Invalid Neusnet identity record format for ${domain}.`);
      }
      publicKeyHex = parts[1]!;
      publicKey = Buffer.from(publicKeyHex, 'hex');
    } catch (err) {
      console.error(`❌ DNS Resolution failed:`, (err as Error).message);
      console.log(`💡 Tip: You can bypass DNS by providing the public key manually with --key <hex>`);
      console.log(`    Or skip verification entirely with --skip-verify`);
      process.exit(1);
    }
  }

  // 2. Fetch Remote Manifest
  let baseUrl = targetHost;
  if (!baseUrl.includes("://")) {
    baseUrl = `http://${baseUrl}`;
  }

  // If the host doesn't already have a port, append the default protocol port
  const urlObj = new URL(baseUrl);
  if (!urlObj.port && !targetHost.includes(":")) {
    urlObj.port = protocolPort.toString();
  }

  const manifestUrl = new URL(MANIFEST_PATH, urlObj.href).href;
  let manifest: Manifest;
  try {
    const response = await fetch(manifestUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    manifest = (await response.json()) as Manifest;
  } catch (err) {
    console.error(`❌ Failed to fetch manifest [${manifestUrl}]:`, (err as Error).message);
    if (process.env.NODE_ENV === 'test') throw err;
    process.exit(1);
  }

  // 3. Verify Manifest Signature
  const contentBytes = canonicalStringify(manifest.content);
  const signatureBytes = Buffer.from(manifest.signature, 'hex');

  if (options.skipVerify) {
    console.warn(`⚠️  WARNING: Skipping manifest signature verification (--skip-verify set)`);
  } else {
    if (!verifySignature(signatureBytes, contentBytes, publicKey)) {
      console.error(`❌ Manifest signature verification failed!`);
      process.exit(1);
    }
    console.log(`✅ Manifest signature verified.`);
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
    console.error(`❌ No bucket found for path '${virtualPath}'`);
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
    console.error(`❌ Resolution failed:`, (err as Error).message);
    process.exit(1);
  }

  if (filesToTransfer.length === 0) {
    console.error(`❌ Path '${virtualPath}' not found.`);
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
    console.log(`  ✅ ${item.virtualPath} -> ${targetPath}`);
  }

  process.stdout.write("\n");
  console.log(`✨ Transfer complete!`);
}
