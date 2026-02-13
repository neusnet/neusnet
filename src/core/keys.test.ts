import { describe, expect, test } from "bun:test";
import { generateKeyPair, signMessage, verifySignature } from "./keys";

describe("Identity & Cryptography", () => {

    test("should generate valid Ed25519 keypairs", () => {
        const keys = generateKeyPair();

        // 1. Verify we got strings back
        expect(typeof keys.privateKey).toBe("string");
        expect(typeof keys.publicKey).toBe("string");

        // 2. Ed25519 hex keys (32 bytes) are 64 characters long
        expect(keys.privateKey.length).toBe(64);
        expect(keys.publicKey.length).toBe(64);

        console.log(`Generated Keypair: ${keys.publicKey.substring(0, 8)}...`);
    });

    test("should sign and verify a message correctly", () => {
        const keys = generateKeyPair();
        const manifestContent = JSON.stringify({
            spec_version: "1.0",
            domain: "example.com",
            buckets: []
        });

        // 1. Sign the message
        const signature = signMessage(manifestContent, keys.privateKey);
        expect(typeof signature).toBe("string");
        expect(signature.length).toBe(128); // Sig is 64 bytes = 128 hex chars

        // 2. Verify it's true
        const isValid = verifySignature(signature, manifestContent, keys.publicKey);
        expect(isValid).toBe(true);
    });

    test("should reject a signature if the message has been tampered with", () => {
        const keys = generateKeyPair();
        const content = "Original Content";
        const tamperedContent = "Original Content!"; // One tiny extra character

        const signature = signMessage(content, keys.privateKey);

        // 3. Verify against the wrong content
        const isValid = verifySignature(signature, tamperedContent, keys.publicKey);
        expect(isValid).toBe(false);
    });

    test("should reject a signature from a different public key", () => {
        const keysA = generateKeyPair();
        const keysB = generateKeyPair();
        const content = "Secret Message";

        const signature = signMessage(content, keysA.privateKey);

        // 4. Try to verify A's signature with B's public key
        const isValid = verifySignature(signature, content, keysB.publicKey);
        expect(isValid).toBe(false);
    });
});