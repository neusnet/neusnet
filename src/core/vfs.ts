import { existsSync } from "fs";
import { mkdir, rm, symlink } from "fs/promises";
import { dirname, join, relative } from "path";
import type { BucketIndex, Manifest } from "../types";
import { getPoolPath } from "./storage";

/**
 * Build the virtual filesystem bridge (symlinks)
 *
 * @param manifest
 * @param storageRoot
 * @param type
 */
export async function buildVfsBridge(
  manifest: Manifest,
  storageRoot: string,
  type: 'pool' | 'mirror' = 'pool'
) {
  const domainDir = join(storageRoot, "virtual", type, manifest.domain);

  // Wipe and rebuild structures consistency (removes deleted files)
  if (existsSync(domainDir)) {
    await rm(domainDir, { recursive: true, force: true });
  }
  await mkdir(domainDir, { recursive: true });

  for (const bucket of manifest.content.buckets) {
    // 1. Load the Shard Index from the pool
    const hash = bucket.index_hash.split(":")[1];
    if (!hash) continue;

    const indexPath = getPoolPath(hash, storageRoot);
    const indexFile = Bun.file(indexPath);
    if (!(await indexFile.exists())) {
      console.warn(`⚠️  Missing index shard for bucket ${bucket.id}: ${hash}`);
      continue;
    }

    const index: BucketIndex = await indexFile.json();

    // 2. Build symlinks for each file in the index
    for (const file of index.files) {
      const symlinkPath = join(domainDir, bucket.id, file.path);

      const fileHash = file.hash.split(":")[1];
      if (!fileHash) continue;

      const blobPath = getPoolPath(fileHash, storageRoot);

      if (!existsSync(blobPath)) {
        console.warn(`⚠️  Missing blob in pool: ${fileHash} for ${file.path}`);
        continue;
      }

      await mkdir(dirname(symlinkPath), { recursive: true } );

      // Make it relative for portability
      const relBlob = join(
        relative(dirname(symlinkPath), dirname(blobPath)),
        fileHash
      );

      // We use original relative() logic but cleaner
      const finalRelBlob = relative(dirname(symlinkPath), blobPath);
      await symlink(finalRelBlob, symlinkPath);
    }
  }
}