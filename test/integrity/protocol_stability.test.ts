import { describe, expect, test } from "bun:test";
import { getPublicKey, verifySignature } from "../../src/core/keys";
import { canonicalStringify } from "../../src/core/manifest";

describe("Protocol Stability (Regression Tests)", () => {

  test("should correctly verify a known-good signature vector (Prevents SHA-512 regressions)", () => {
    // This private key generates public key: 8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad
    // We use a known working vector to ensure the SHA-512 plugin and noble-ed25519 are correctly linked.
    const publicKeyHex = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
    const signatureHex = "39e2b10bb38119317152653fe3e537fe9c099e4a5452ce2a10ec2bcbbe5aefcbc27fccccd563076bcc3684f949be17b542d0f85baee3f06f2e81d98f8afac400";

    const content = {
        metadata: {
            title: "Stability Test",
            timestamp: 123456789,
            updated: "2026-02-21T12:00:00Z"
        },
        buckets: [],
        relays: []
    };

    const pubKey = Buffer.from(publicKeyHex, "hex");
    const signature = Buffer.from(signatureHex, "hex");
    const contentBytes = canonicalStringify(content);

    // If this fails, it means the canonicalStringify OR the Ed25519/SHA512 hook is broken
    const isValid = verifySignature(signature, contentBytes, pubKey);
    expect(isValid).toBe(true);
  });

  test("canonicalStringify should be stable across re-parsing", () => {
    const original = {
      z: 1,
      a: 2,
      m: {
        x: 10,
        b: 5
      }
    };

    const bytes1 = canonicalStringify(original);
    const str1 = new TextDecoder().decode(bytes1);

    const parsed = JSON.parse(str1);
    const bytes2 = canonicalStringify(parsed);
    const str2 = new TextDecoder().decode(bytes2);

    expect(str1).toBe(str2);
    expect(str1).toBe('{"a":2,"m":{"b":5,"x":10},"z":1}');
  });

  test("should derive the same public key consistently", () => {
     const privHex = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
     const expectedPubHex = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";

     const pub = getPublicKey(Buffer.from(privHex, "hex"));
     expect(Buffer.from(pub).toString("hex")).toBe(expectedPubHex);
  });
});
