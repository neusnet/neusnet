import { describe, expect, test } from "bun:test";
import { generateKeyPair, signMessage, verifySignature } from "./keys";
import { canonicalStringify } from "./manifest";

describe("Identity & Cryptography", () => {

  test("should generate valid Ed25519 keypairs", () => {
    const keys = generateKeyPair();

    // 1. Verify that Uint8Arrays are returned (binary mode)
    expect(keys.privateKey).toBeInstanceOf(Uint8Array);
    expect(keys.publicKey).toBeInstanceOf(Uint8Array);

    // 2. Ed25519 binary keys are exactly 32 bytes long
    expect(keys.privateKey.length).toBe(32);
    expect(keys.publicKey.length).toBe(32);
  });

  test("should sign and verify a message correctly", () => {
    const keys = generateKeyPair();
    const manifestContent = canonicalStringify({
      spec_version: "1.0",
      domain: "example.com",
      buckets: []
    });

    // 1. Sign the message
    const signature = signMessage(manifestContent, keys.privateKey);
    expect(signature).toBeInstanceOf(Uint8Array);
    expect(signature.length).toBe(64); // Sig is 64 bytes = 128 hex chars

    // 2. Verify it's true
    const isValid = verifySignature(signature, manifestContent, keys.publicKey);
    expect(isValid).toBe(true);
  });

  test("should reject a signature if the message has been tampered with", () => {
    const keys = generateKeyPair();
    const content = "Original Content";
    const tamperedContent = "Original Content!"; // One tiny extra character

    const signature = signMessage(new TextEncoder().encode(content), keys.privateKey);

    // 3. Verify against the wrong content
    const isValid = verifySignature(signature, new TextEncoder().encode(tamperedContent), keys.publicKey);
    expect(isValid).toBe(false);
  });

  test("should reject a signature from a different public key", () => {
    const keysA = generateKeyPair();
    const keysB = generateKeyPair();
    const content = "Secret Message";

    const signature = signMessage(new TextEncoder().encode(content), keysA.privateKey);

    // 4. Try to verify A's signature with B's public key
    const isValid = verifySignature(signature, new TextEncoder().encode(content), keysB.publicKey);
    expect(isValid).toBe(false);
  });
});
