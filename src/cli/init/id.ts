import { join } from "path";
import { MANIFEST_FILENAME } from "../../core/constants";
import { getPublicKey } from "../../core/keys";
import { fail } from "../utils/style";

/**
 * Displays the current node's identity (domain and public key).
 *
 * @param storageRoot - The local storage root
 */
export async function idAction(storageRoot: string) {
  const keyPath = join(storageRoot, "identity.key");
  const manifestPath = join(storageRoot, MANIFEST_FILENAME);

  const keyFile = Bun.file(keyPath);
  if (!(await keyFile.exists())) {
    fail(`Identity key not found at ${keyPath}. Run 'neus init' first.`);
    process.exit(1);
  }

  // 1. Load Private Key and Derive Public Key
  const hexKey = (await keyFile.text()).trim();
  const privateKey = Buffer.from(hexKey, 'hex');

  const publicKey = getPublicKey(privateKey);
  const publicKeyHex = Buffer.from(publicKey).toString('hex');

  // 2. Load Domain from Manifest (if it exists)
  let domain = "unknown";
  const manifestFile = Bun.file(manifestPath);
  if (await manifestFile.exists()) {
    const manifest = await manifestFile.json();
    domain = manifest.domain;
  }

  console.log(`\n🆔 Neusnet Identity`);
  console.log(`📡 Domain:     ${domain}`);
  console.log(`🔑 Public Key: ${publicKeyHex}`);
  console.log(`\n💡 To allow others to transfer files from you via DNS, add this TXT record:`);
  console.log(`   Host: _neusnet.${domain}`);
  console.log(`   Value: v=neus1; k=${publicKeyHex}\n`);
}
