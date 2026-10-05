import * as ed from "@noble/ed25519";
import type { KeyPair } from "../types";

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
