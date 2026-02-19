import * as ed from "@noble/ed25519";
import { createHash } from "crypto";
import type { KeyPair } from "../types";

// Plugin to provide SHA-512 for @noble/ed25519 version 3.0.0
ed.hashes.sha512 = (...messages: Uint8Array[]) => {
  const hash = createHash("sha512");
  for (const msg of messages) hash.update(msg);
  return hash.digest();
};

/**
 * Generates a new Ed25519 keypair.
 * Returns hex-encoded strings for easy storage.
 * @returns An object containing the private and public keys
 */
export function generateKeyPair(): KeyPair {
  // 1. Generate 32 random bytes for the private key
  const privKey = ed.utils.randomSecretKey();

  // 2. Derive the public key from the private key
  const pubKey = ed.getPublicKey(privKey);

  return {
    privateKey: Buffer.from(privKey).toString('hex'),
    publicKey: Buffer.from(pubKey).toString('hex')
  } as KeyPair
}

/**
 * Signs a message (usually the Manifest JSON string).
 * @param message The string to sign
 * @param privateKeyHex The hex-encoded private key
 */
export function signMessage(message: string, privateKeyHex: string): string {
  // 1. Convert the message string to bytes
  const messageBytes = new TextEncoder().encode(message);
  // 2. Convert the hex-encoded private key to bytes
  const privBytes = Buffer.from(privateKeyHex, 'hex');
  // 3. Sign the message bytes with the private key
  const signature = ed.sign(messageBytes, privBytes);

  return Buffer.from(signature).toString('hex');
}

/**
 * Verifies a signature against a message and public key.
 * @param signatureHex The hex-encoded signature
 * @param message The string to verify
 * @param publicKeyHex The hex-encoded public key
 */
export function verifySignature(
  signatureHex: string,
  message: string,
  publicKeyHex: string
): boolean {
  const sigBytes = Buffer.from(signatureHex, 'hex');
  const msgBytes = new TextEncoder().encode(message);
  const pubBytes = Buffer.from(publicKeyHex, 'hex');

  return ed.verify(sigBytes, msgBytes, pubBytes);
}