import { join } from "path";
import { loadManifest } from "../../core/manifest";
import { resolveProtocolPath } from "../../core/resolve";

/**
 * CLI Action: Resolves a neus:// URI against a local storage pool.
 *
 * @param uri - The URI of the resource to resolve (e.g., neus://my.domain/photos/cat.jpg).
 * @param options - The options for resolving the resource.
 * @param options.storage - The storage path for the node.
 */
export async function resolveAction(
  uri: string, options: {
    storageRoot: string
  }
) {
  try {
    // 1. Parse using standard URL constructor
    // Note: 'neus://' is replaced with 'http://' temporarily because native
    // URL support for unknown protocols can be inconsistent across runtimes.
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

    // 3. Perform the Merkle-Sharded Resolution
    const meta = await resolveProtocolPath(manifest, virtualPath, options.storageRoot);
    if (meta) {
      console.log("\n✅ Success!");
      console.log(`   Hash:     ${meta.hash}`);
      console.log(`   Size:     ${(meta.size / 1024).toFixed(2)} KB`);
      console.log(`   Type:     ${meta.mime_type}`);
    } else {
      console.error(`❌ Path '${virtualPath}' not found in domain '${domain}'`);
      process.exit(1);
    }
  } catch (err) {
    console.error("❌ Resolution failed:", (err as Error).message);
    process.exit(1);
  }
}