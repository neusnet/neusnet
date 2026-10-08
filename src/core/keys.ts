import * as ed from "@noble/ed25519";
import { resolveTxt } from "dns/promises";
import type { KeyPair } from "../types";

const IDENTITY_RECORD_PREFIX = "v=neus1; k=";

// @noble/ed25519 v3 has no sync sha512; required by sign/verify/getPublicKey.
ed.hashes.sha512 = (m) => new Bun.CryptoHasher("sha512").update(m).digest();

/**
 * Generates a new Ed25519 keypair.
 *
 * @returns An object containing the private and public keys
 */
export function generateKeyPair(): KeyPair {
  const privKey = ed.utils.randomSecretKey();
  const pubKey = ed.getPublicKey(privKey);

  return {
    privateKey: privKey,
    publicKey: pubKey
  } as KeyPair
}

/**
 * Derives a public key from a private key.
 */
export function getPublicKey(privateKey: Uint8Array): Uint8Array {
  return ed.getPublicKey(privateKey);
}

/**
 * Signs a message (usually the Manifest JSON string).
 *
 * @param messageBytes The message bytes to sign
 * @param privateKey The private key
 * @returns The signature as a Uint8Array
 */
export function signMessage(messageBytes: Uint8Array, privateKey: Uint8Array): Uint8Array {
  const signature = ed.sign(messageBytes, privateKey);

  return signature;
}

/**
 * Verifies a signature against a message and public key.
 *
 * @param signature The signature
 * @param messageBytes The message bytes to verify
 * @param publicKey The public key
 */
export function verifySignature(
  signature: Uint8Array,
  messageBytes: Uint8Array,
  publicKey: Uint8Array
): boolean {
  return ed.verify(new Uint8Array(signature), new Uint8Array(messageBytes), new Uint8Array(publicKey));
}

/**
 * Parses a hex Ed25519 public key, rejecting anything that isn't exactly 32 bytes.
 * (Buffer.from(hex) silently drops invalid characters, so validate first.)
 *
 * @param hex The public key as 64 hex characters
 * @returns The public key bytes
 */
export function parsePublicKeyHex(hex: string): Uint8Array {
  const clean = hex.trim();
  if (!/^[0-9a-f]{64}$/i.test(clean)) {
    throw new Error("Malformed identity key: expected 64 hex characters.");
  }
  return new Uint8Array(Buffer.from(clean, "hex"));
}

/**
 * Resolves a domain's public key from its `_neusnet.<domain>` TXT record.
 * The domain is the trust anchor: this key is what manifests are verified against.
 *
 * @param domain The domain to resolve
 * @returns The domain's public key bytes
 */
export async function resolveDomainKey(domain: string): Promise<Uint8Array> {
  const records = await resolveTxt(`_neusnet.${domain}`);
  // A TXT record may arrive split into chunks; join each before matching.
  const record = records.map(chunks => chunks.join("")).find(r => r.startsWith(IDENTITY_RECORD_PREFIX));
  if (!record) {
    throw new Error(`No identity record found at _neusnet.${domain}.`);
  }
  return parsePublicKeyHex(record.slice(IDENTITY_RECORD_PREFIX.length));
}
