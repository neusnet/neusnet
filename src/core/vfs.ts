import { existsSync } from "fs";
import { mkdir, rm, symlink } from "fs/promises";
import { dirname, join, relative } from "path";
import type { Manifest } from "../types";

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
  const poolDir = join(storageRoot, "pool");

  // Wipe and rebuild structures consitency (removes deleted files)
  if (existsSync(domainDir)) {
    await rm(domainDir, { recursive: true, force: true });
  }
  await mkdir(domainDir, { recursive: true });

  for (const bucket of manifest.content.buckets) {
    for (const file of bucket.files) {
      const symlinkPath = join(domainDir, bucket.id, file.path);

      const [algo, hash] = file.hash.split(":");
      // Sharding Level 1 (0-2), Level 2 (2-4), Level 3 (4-6)
      const blobPath = join(
        poolDir,
        algo!,
        hash!.substring(0, 2),
        hash!.substring(2, 4),
        hash!.substring(4, 6),
        hash!
      );

      if (!existsSync(blobPath)) continue;

      await mkdir(dirname(symlinkPath), { recursive: true } );

      // Make it relative for portability
      const relBlobl = relative(dirname(symlinkPath), blobPath);
      await symlink(relBlobl, symlinkPath);
    }
  }
}