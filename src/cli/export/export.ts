import { existsSync } from "fs";
import { mkdir } from "fs/promises";
import { dirname, join, relative } from "path";
import { parseProtocolUri, resolveAllByPrefix, resolveProtocolPath } from "../../core/resolve";
import { getPoolPath } from "../../core/storage";
import { normalizePath } from "../../core/utils/paths";
import type { Manifest } from "../../types";

/**
 * Export a resource from the Neusnet node to the local filesystem.
 *
 * @param uri - The URI of the resource to export (e.g., neus://example.domain/photos/cat.jpg).
 * @param options - The options for exporting the resource.
 * @param options.destination - The destination path for the exported resource.
 * @param options.storageRoot - The root directory of the Neusnet storage.
 */
export async function exportAction(
  virtualPath: string,
  options: {
    storageRoot: string
    output?: string;
  }
): Promise<boolean> {
  try {
    console.log(`🔍 Resolving local path: ${virtualPath} ...`);

    // 1. Load Local Manifest
    const manifestPath = join(options.storageRoot, "neusnet.manifest.json");
    const file = Bun.file(manifestPath);
    if (!(await file.exists())) {
      console.error(`❌ Local manifest not found at ${manifestPath}. Run 'neus init' or 'neus transfer' first.`);
      process.exit(1);
    }

    const manifest: Manifest = await file.json();

    // Normalize the path: if the user provided a full neus:// URI,
    // the protocol and domain are stripped to obtain only the virtual path.
    let pathResolve = virtualPath;
    if (virtualPath.startsWith("neus://")) {
      const { virtualPath: parsedPath } = parseProtocolUri(virtualPath);
      pathResolve = parsedPath;
    }

    // 2. Resolution
    const singleFile = await resolveProtocolPath(manifest, pathResolve, options.storageRoot);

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

      // If output is a directory, append the filename
      if (existsSync(targetPath) && (await Bun.file(targetPath).stat()).isDirectory()) {
        targetPath = join(targetPath, file_name);
      }

      console.log(` Exporting file: ${singleFile.path} -> ${targetPath}`);
      await Bun.write(targetPath, Bun.file(poolPath));
      console.log(`✨ Success!`);
    } else {
      // --- Prefix/Directory Mode ---
      const files = await resolveAllByPrefix(manifest, pathResolve, options.storageRoot);

      if (files.length === 0) {
        console.error(`❌ Resolution failed: Path '${pathResolve}' not found in local manifest.`);
        process.exit(1);
      }

      console.log(`📂 Found ${files.length} files under ${pathResolve}. Exporting...`);

      const baseDestination = options.output || "./";
      const searchPathNorm = normalizePath(pathResolve);
      const pathParts = searchPathNorm.split("/").filter(Boolean);
      const parentPath = pathParts.slice(0, -1).join("/");

      for (const item of files) {
        const itemVirtualPath = normalizePath(item.virtualPath);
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
