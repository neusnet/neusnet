import { join } from "path";
import type { KeyOptions } from "../../types";
import { Logger } from "../logger";

const log = new Logger('keys');

/**
 * Resolves the private key from the options or environment variables.
 *
 * @param options
 * @returns The private key as a Uint8Array
 */
export async function resolvePrivateKey(options: KeyOptions): Promise<Uint8Array> {
  // Priority: 1. Explicit --key flag, 2. identity.key in storage, 3. Env var
  let privateKeyStr = options.key;

  if (privateKeyStr) {
    log.info(`🛡️  Using private key from CLI flag.`);
  }

  if (!privateKeyStr) {
    const localKeyPath = join(options.storageRoot, "identity.key");
    const localKeyFile = Bun.file(localKeyPath);
    if (await localKeyFile.exists()) {
      log.info(`🛡️  Using identity key from: ${localKeyPath}`);
      privateKeyStr = (await localKeyFile.text()).trim();
    }
  }

  if (!privateKeyStr) {
    throw new Error("Missing Identity Key. No 'identity.key' found in storage and no --key provided. Run 'neus init' to generate a new identity.");
  }

  const isHex = /^[0-9a-fA-F]{64}$/.test(privateKeyStr);
  if (!isHex) {
    const keyFile = Bun.file(privateKeyStr);
    if (await keyFile.exists()) {
      privateKeyStr = (await keyFile.text()).trim();
    } else {
      throw new Error("Private Key must be a 64-char hex string or a valid file path.");
    }
  }

  // Final validation and conversion to binary
  if (!/^[0-9a-fA-F]{64}$/.test(privateKeyStr)) {
    throw new Error("Resolved Private Key is not a valid 64-char hex string.");
  }

  return new Uint8Array(Buffer.from(privateKeyStr, 'hex'));
}
