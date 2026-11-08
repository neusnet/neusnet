import { join } from "path";
import { MANIFEST_FILENAME } from "../../core/constants";
import { loadManifest } from "../../core/manifest";
import { parseProtocolUri, resolveProtocolPath } from "../../core/resolve";
import { fail, success } from "../utils/style";

/**
 * CLI Action: Resolves a neus:// URI against a local storage pool.
 *
 * @param uri - The URI of the resource to resolve (e.g., neus://example.domain/photos/cat.jpg).
 * @param options - The options for resolving the resource.
 * @param options.storage - The storage path for the node.
 */
export async function resolveAction(
  uri: string, options: {
    storageRoot: string
  }
) {
  try {
    const { domain, virtualPath } = parseProtocolUri(uri);

    console.log(`🔍 Resolving ${uri} ...`);

    // 2. Load Local Manifest
    const manifestPath = join(options.storageRoot, MANIFEST_FILENAME);
    const manifest = await loadManifest(manifestPath, domain);
    if (!manifest) {
      fail(`Local manifest not found for domain ${domain} at ${manifestPath}`);
      process.exit(1);
    }

    // 3. Perform the Merkle-Sharded Resolution
    const meta = await resolveProtocolPath(manifest, virtualPath, options.storageRoot);
    if (meta) {
      console.log("");
      success(`Success!`);
      console.log(`   Hash:     ${meta.hash}`);
      console.log(`   Size:     ${(meta.size / 1024).toFixed(2)} KB`);
      console.log(`   Type:     ${meta.mime_type}`);
    } else {
      fail(`Path '${virtualPath}' not found in domain '${domain}'`);
      process.exit(1);
    }
  } catch (err) {
    fail(`Resolution failed: ${(err as Error).message}`);
    process.exit(1);
  }
}
