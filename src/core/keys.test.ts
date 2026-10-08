import { describe, expect, spyOn, test } from "bun:test";
import * as dnsPromises from "dns/promises";
import { generateKeyPair, parsePublicKeyHex, resolveDomainKey, signMessage, verifySignature } from "./keys";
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

  test("parsePublicKeyHex accepts only 32-byte hex keys", () => {
    const hex = "ab".repeat(32);
    expect(parsePublicKeyHex(hex).length).toBe(32);
    expect(() => parsePublicKeyHex(hex.slice(2))).toThrow("Malformed");
    expect(() => parsePublicKeyHex(hex + " junk")).toThrow("Malformed");
    expect(() => parsePublicKeyHex("zz".repeat(32))).toThrow("Malformed");
  });

  test("resolveDomainKey reads the _neusnet TXT record", async () => {
    const hex = "cd".repeat(32);
    const records: Record<string, string[][]> = {
      // Chunked record: must be joined before matching
      "_neusnet.chunked.com": [["unrelated"], ["v=neus1; k=", hex]],
      "_neusnet.short.com": [["v=neus1; k=abcd"]],
      "_neusnet.none.com": [["v=spf1 -all"]],
    };
    const spy = spyOn(dnsPromises, "resolveTxt").mockImplementation(async (name: string) => records[name] ?? []);
    try {
      expect(Buffer.from(await resolveDomainKey("chunked.com")).toString("hex")).toBe(hex);
      await expect(resolveDomainKey("short.com")).rejects.toThrow("Malformed");
      await expect(resolveDomainKey("none.com")).rejects.toThrow("No identity record");
    } finally {
      spy.mockRestore();
    }
  });
});
