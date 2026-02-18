import { existsSync } from "fs";
import { join } from "path";
import { loadManifest } from "../../core/manifest";
import { resolveProtocolPath } from "../../core/resolve";
import { getPoolPath } from "../../core/storage";

export async function exportAction(uri: string, options: { destination?: string; storage: string }) {

    const url = new URL(uri.replace("neus://", "http://"));
    if (uri.split(":")[0] !== "neus") {
      throw new Error("Invalid protocol. Use neus://");
    }

    const domain = url.hostname;
    const virtualPath = decodeURIComponent(url.pathname);

    console.log(`🔍 Resolving ${uri} ...`);

    // 2. Load Local Manifest
    const manifestPath = join(options.storage, "neusnet.manifest.json");
    const manifest = await loadManifest(manifestPath, domain);
    if (!manifest) {
      console.error(`❌ Local manifest not found for domain ${domain} at ${manifestPath}`);
      process.exit(1);
    }

    // 3. Perform the Merkle-Sharded Resolution
    const meta = await resolveProtocolPath(manifest, virtualPath, options.storage);
    if (!meta) {
      console.error("❌ Resolution failed: Path not found in manifest.");
      process.exit(1);
    }

    // 4. Locate the Blob in the Pool
    const cleanHash = meta.hash.replace("sha256:", "");
    const poolPath = getPoolPath(cleanHash, options.storage);
    if (!existsSync(poolPath)) {
      console.error(`❌ Content Missing: Hash ${cleanHash} not found in local pool.`);
      console.log("💡 You might need to 'mirror' this domain first.");
      process.exit(1);
    }

    // 5. Determine the Destination
    const file_name = meta.path.split("/").pop()!;
    let targetPath = options.destination || "./";
    if (existsSync(targetPath) && (await Bun.file(targetPath).stat()).isDirectory()) {
      targetPath = join(targetPath, file_name);
    }

  // 6. Extraction
  console.log(`📥 Extracting ${file_name} ...`);

  await Bun.write(targetPath, Bun.file(poolPath));

  console.log(`✨ Success! File exported to: ${targetPath}`);
}