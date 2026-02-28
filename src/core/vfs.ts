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
 * Helper to sanitize hashes for the pool, supporting both prefixed and raw hex.
 */
function sanitizeHash(hash: string): string {
  return hash.startsWith("sha256:") ? hash.substring(7) : hash;
}

/**
 * Recursively builds the symlink tree from a Shard Index.
 */
async function buildVfsNode(
  hash: string,
  currentDir: string,
  storageRoot: string
): Promise<void> {
  const cleanHash = sanitizeHash(hash);
  const indexPath = getPoolPath(cleanHash, storageRoot);
  const indexFile = Bun.file(indexPath);

  if (!(await indexFile.exists())) {
    console.warn(`⚠️  Missing index shard in pool: ${cleanHash.substring(0, 8)}`);
    return;
  }

  const index: BucketIndex = await indexFile.json();

  for (const entry of index.entries) {
    const entryPath = join(currentDir, entry.name);

    if (entry.type === "directory") {
      await mkdir(entryPath, { recursive: true });
      await buildVfsNode(entry.hash, entryPath, storageRoot);
    } else {
      const fileHash = sanitizeHash(entry.hash);
      const blobPath = getPoolPath(fileHash, storageRoot);

      if (!existsSync(blobPath)) {
        console.warn(`⚠️  Missing blob in pool: ${fileHash.substring(0, 8)} for ${entry.name}`);
        continue;
      }

      await mkdir(dirname(entryPath), { recursive: true });

      if (process.platform === "win32") {
        const { win32 } = await import("path");
        const targetPath = win32.resolve(blobPath);
        const finalEntryPath = win32.resolve(entryPath);

        const { link, symlink: winSymlink } = await import("fs/promises");
        try {
          await link(targetPath, finalEntryPath);
        } catch (err: any) {
          try {
            await winSymlink(targetPath, finalEntryPath, "file");
          } catch (symErr: any) {
            console.error(`❌ Windows VFS Error for '${entry.name}'.`);
          }
        }
      } else {
        const { symlink: nixSymlink } = await import("fs/promises");
        // Ensure atomic symlink creation: remove if exists (broken link fallback)
        if (existsSync(entryPath)) {
          const { unlink } = await import("fs/promises");
          await unlink(entryPath);
        }
        const relPath = relative(dirname(entryPath), blobPath);
        await nixSymlink(relPath, entryPath);
      }
    }
  }
}
