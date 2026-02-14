import { describe, expect, test } from "bun:test";
import type { BucketDraft, FileMetadata } from "../types";
import { generateKeyPair, verifySignature } from "./keys";
import { canonicalStringify, createManifest } from "./manifest";

describe("Manifest System", () => {
  test("should create a verifiable signed manifest", () => {
    // 1. Setup the Identity
    const keys = generateKeyPair();
    const domain = "neusnet.org";

    const files: FileMetadata[] = [
      { path: "docs/intro.md", hash: "sha256:abc", size: 100, mimeType: "text/markdown", modified: new Date().toISOString() },
      { path: "README.md", hash: "sha256:123", size: 200, mimeType: "text/markdown", modified: new Date().toISOString() }
    ];

    const buckets: BucketDraft[] = [
      {
        id: "root",
        path: "/",
        files: files
      }
    ];

    // 3. Act: Generate the Manifest
    const manifest = createManifest(domain, buckets, keys.privateKey);

    // 4. Verification: Domain and Version
    expect(manifest.spec_version).toBe("1.0");
    expect(manifest.domain).toBe(domain);

    // 5. Verification: Content Structure
    expect(manifest.content.buckets.length).toBe(1);

    const bucket = manifest.content.buckets[0];
    // Ensure sorting moved README.md (starts with /R) ahead of /docs (starts with /d)
    expect(bucket?.files[0]?.path).toBe("README.md");
    expect(bucket?.fileCount).toBe(2);

    // 6. Verification: Cryptographic Signature
    const contentJson = canonicalStringify(manifest.content);
    console.log("Content JSON:", contentJson);
    const isValid = verifySignature(manifest.signature, contentJson, keys.publicKey);

    expect(isValid).toBe(true);
    console.log("Manifest verified with key:", keys.publicKey.substring(0, 8));
  });
});