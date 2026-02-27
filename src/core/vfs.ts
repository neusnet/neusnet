import { existsSync } from "fs";
import { mkdir, rm } from "fs/promises";
import { dirname, join, relative } from "path";
import type { BucketIndex, Manifest } from "../types";
import { getPoolPath } from "./storage";

/**
 * Build the virtual filesystem bridge (symlinks)
 *
 * @param manifest The manifest to build the virtual filesystem bridge for.
 * @param storageRoot The root directory of the local storage.
 * @param type The type of the virtual filesystem bridge to build.
 * @returns A promise that resolves when the virtual filesystem bridge is built.
 */
export async function buildVfsBridge(
  manifest: Manifest,
  storageRoot: string,
  type: 'pool' | 'mirror' = 'pool'
) {
  // ALIGNMENT:
  // Mirrored -> ~/neus/mirror/alice.com/virtual/
  // Local    -> ~/neus/virtual/
  const domainDir = type === 'mirror'
    ? join(storageRoot, "mirror", manifest.domain, "virtual")
    : join(storageRoot, "virtual");

  // 1. Wipe and rebuild for consistency
  if (existsSync(domainDir)) {
    await rm(domainDir, { recursive: true, force: true });
  }
  await mkdir(domainDir, { recursive: true });

  // 2. Process each bucket
  for (const bucket of manifest.content.buckets) {
    // Logic: We mount based on the virtual PATH defined in the manifest,
    // not the internal Bucket ID. This ensures consistency with the Gateway.
    const relativeMount = bucket.path.replace(/^\/+/, "");
    const bucketDir = join(domainDir, relativeMount);

    await mkdir(bucketDir, { recursive: true });
    await buildVfsNode(bucket.index_hash, bucketDir, storageRoot);
  }
}

/**
 * Recursively builds the symlink tree from a Shard Index.
 *
 * @param hash The hash of the index node to build.
 * @param currentDir The current directory to build the symlink tree in.
 * @param storageRoot The root directory of the local storage.
 * @returns A promise that resolves when the symlink tree is built.
 */
async function buildVfsNode(
  hash: string,
  currentDir: string,
  storageRoot: string
): Promise<void> {
  const [_, cleanHash] = hash.split(":");
  if (!cleanHash) return;

  const indexPath = getPoolPath(cleanHash, storageRoot);
  const indexFile = Bun.file(indexPath);

  if (!(await indexFile.exists())) {
    console.warn(`⚠️  Missing index shard: ${cleanHash}`);
    return;
  }

  const index: BucketIndex = await indexFile.json();

  for (const entry of index.entries) {
    const entryPath = join(currentDir, entry.name);

    if (entry.type === "directory") {
      // Create sub-directory and recurse
      await mkdir(entryPath, { recursive: true });
      await buildVfsNode(entry.hash, entryPath, storageRoot);
    } else {
      // Create symlink for file
      const [__, fileHash] = entry.hash.split(":");
      if (!fileHash) continue;

      const blobPath = getPoolPath(fileHash, storageRoot);
      if (!existsSync(blobPath)) {
        console.warn(`⚠️  Missing blob in pool: ${fileHash} for ${entry.name}`);
        continue;
      }

      await mkdir(dirname(entryPath), { recursive: true });

      const isWin = process.platform === "win32";
      const { win32 } = await import("path");

      // Windows Path Normalization
      const targetPath = isWin ? win32.resolve(blobPath) : blobPath;
      const finalEntryPath = isWin ? win32.resolve(entryPath) : entryPath;

      if (isWin) {
        // PREMIUM WINDOWS STRATEGY:
        // We use Hard Links for files by default. Unlike Symlinks, Hard Links are
        // indistinguishable from real files to the Windows Shell. This ensures
        // that icons, extensions, and double-click associations work perfectly.
        const { link, symlink: winSymlink } = await import("fs/promises");
        try {
          await link(targetPath, finalEntryPath);
        } catch (err: any) {
          // Fallback 1: Cross-drive or permission error
          // If the pool and VFS are on different drives (EXDEV), hard links fail.
          // In that case, we fall back to a standard Absolute Symlink.
          try {
            await winSymlink(targetPath, finalEntryPath, "file");
          } catch (symErr: any) {
            console.error(`❌ Windows VFS Error: Could not create link for '${entry.name}'.`);
            console.error(`   Tip: Enable Developer Mode or run as Admin for better VFS support.`);
          }
        }
      } else {
        // STANDARD LINUX/UNIX STRATEGY:
        // Relative symlinks are perfect for Unix-style portability and zero-copy mirroring.
        const { symlink: nixSymlink } = await import("fs/promises");
        const relPath = relative(dirname(entryPath), blobPath);
        await nixSymlink(relPath, entryPath);
      }
    }
  }
}
