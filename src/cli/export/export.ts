import { existsSync } from "fs";
import { mkdir } from "fs/promises";
import { dirname, join, relative } from "path";
import { loadManifest } from "../../core/manifest";
import { resolveProtocolPath, resolveProtocolPrefix } from "../../core/resolve";
import { getPoolPath } from "../../core/storage";
import { normalizePath } from "../../core/utils/paths";
import { decodedTextSpanIntersectsWith } from "typescript";

/**
 * Export a resource from the Neusnet node to the local filesystem.
 *
 * @param uri - The URI of the resource to export (e.g., neus://my.domain/photos/cat.jpg).
 * @param options - The options for exporting the resource.
 * @param options.destination - The destination path for the exported resource.
 * @param options.storageRoot - The root directory of the Neusnet storage.
 */
export async function exportAction(
  uri: string,
  options: {
    storageRoot: string
    output?: string;
  }
): Promise<boolean> {
  try {
    const url = new URL(uri.replace("neus://", "http://"));
    if (uri.split(":")[0] !== "neus") {
      throw new Error("Invalid protocol. Use neus://");
    }

    const domain = url.hostname;
    const virtualPath = decodeURIComponent(url.pathname);

    console.log(`🔍 Resolving ${uri} ...`);

    // 2. Load Local Manifest
    const manifestPath = join(options.storageRoot, "neusnet.manifest.json");
    const manifest = await loadManifest(manifestPath, domain);
    if (!manifest) {
      console.error(`❌ Local manifest not found for domain ${domain} at ${manifestPath}`);
      process.exit(1);
    }

    // 3. Resolution
    const singleFile = await resolveProtocolPath(manifest, virtualPath, options.storageRoot);

    if (singleFile) {
      // --- Single File Mode ---
      const cleanHash = singleFile.hash.replace("sha256:", "");
      const poolPath = getPoolPath(cleanHash, options.storageRoot);

      if (!existsSync(poolPath)) {
        console.error(`❌ Content Missing: Hash ${cleanHash} not found in local pool.`);
        process.exit(1);
      }

      const file_name = singleFile.path.split("/").pop()!;
      let targetPath = options.output || "./";
      if (existsSync(targetPath) && (await Bun.file(targetPath).stat()).isDirectory()) {
        targetPath = join(targetPath, file_name);
      }

      console.log(` Exporting file: ${singleFile.path} -> ${targetPath}`);
      await Bun.write(targetPath, Bun.file(poolPath));
      console.log(`✨ Success!`);
    } else {
      // --- Prefix/Directory Mode ---
      const files = await resolveProtocolPrefix(manifest, virtualPath, options.storageRoot);

      if (files.length === 0) {
        console.error("❌ Resolution failed: Path not found in manifest.");
        process.exit(1);
      }

      console.log(`📂 Found ${files.length} files under ${virtualPath}. Exporting...`);

      const baseDestination = options.output || "./";
      // Preserves the structure relative to the parent of the requested folder
      // e.g. exporting /photos/vacation to /tmp
      // searchPath is "photos/vacation"
      // file path "photos/vacation/1.jpg" should go to /tmp/vacation/1.jpg ?
      // No, usually if you export "photos", you get a "photos" folder.

      const searchPathNorm = normalizePath(virtualPath);
      // Determine the common prefix to strip
      // If virtualPath is /photos, strip the parent of photos
      const pathParts = searchPathNorm.split("/").filter(Boolean);
      const parentPath = pathParts.slice(0, -1).join("/");

      for (const item of files) {
        const itemVirtualPath = normalizePath(item.virtualPath);

        // Compute relative path from parentPath
        // e.g. itemVirtualPath = photos/vacation/1.jpg, parentPath = photos
        // result = vacation/1.jpg
        const relPath = parentPath ? relative(parentPath, itemVirtualPath) : itemVirtualPath;
        const targetPath = join(baseDestination, relPath);

        const cleanHash = item.meta.hash.replace("sha256:", "");
        const poolPath = getPoolPath(cleanHash, options.storageRoot);

        if (!existsSync(poolPath)) {
          console.warn(`⚠️  Skipping ${item.virtualPath}: Content missing from pool.`);
          continue;
        }

        await mkdir(dirname(targetPath), { recursive: true });
        await Bun.write(targetPath, Bun.file(poolPath));
        console.log(`  ▲ ${item.virtualPath} -> ${targetPath}`);
      }

      console.log(`\n✨ Success! Exported ${files.length} files to ${baseDestination}`);
    }
  } catch (err) {
    console.error("❌ Export failed:", (err as Error).message);
    process.exit(1);
  }

  return true;
}