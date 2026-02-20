import { existsSync } from "fs";
import { mkdir, writeFile } from "fs/promises";
import { join } from "path";
import { expandTilde } from "../../core/config";
import { generateKeyPair } from "../../core/keys";
import { canonicalStringify, createManifest } from "../../core/manifest";

/**
 * Initialize a new Neusnet node.
 *
 * @param options - The options for initializing the node.
 * @param options.domain - The domain name for the node.
 * @param options.storage - The storage path for the node.
 */
export async function initAction(options: { domain: string; storageRoot: string }) {
  const domain = options.domain;
  const storageRoot = options.storageRoot;
  const keyPath = join(storageRoot, "identity.key");
  const manifestPath = join(storageRoot, "neusnet.manifest.json");

  // 1. Ensure storage directory exists
  if (!existsSync(storageRoot)) {
    await mkdir(storageRoot, { recursive: true });
    console.log(`📁 Created storage directory: ${storageRoot}`);
  }

  // 2. Identity Check/Generation
  let privateKey: Uint8Array;
  if (!existsSync(keyPath)) {
    console.log("🔑 Generating new Ed25519 identity...");
    const keys = generateKeyPair();
    privateKey = keys.privateKey;
    // Save as hex for portability/readability
    await writeFile(keyPath, Buffer.from(privateKey).toString('hex'), "utf-8");
    console.log(`✅ Identity saved to ${keyPath}`);
    console.log(`📡 Your Public Key: ${Buffer.from(keys.publicKey).toString('hex')}`);
  } else {
    const hexKey = await Bun.file(keyPath).text();
    privateKey = Buffer.from(hexKey.trim(), 'hex');
    console.log("ℹ️  Existing identity found.");
  }

  // 3. Manifest Check/Generation
  if (!existsSync(manifestPath)) {
    console.log(`📄 Creating bootstrap manifest for ${domain}...`);
    // Create an empty manifest with no buckets initially
    const manifest = createManifest(domain, [], privateKey);
    await writeFile(manifestPath, canonicalStringify(manifest));
    console.log("✅ Manifest initialized.");
  } else {
    console.log("ℹ️  Existing manifest found. Skipping creation.");
  }

  console.log(`\n✨ Neusnet project initialized for ${domain}!`);
  console.log(`🚀 Next step: Run 'neus serve' to start your node.`);
}