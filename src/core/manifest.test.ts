import { describe, expect, test } from "bun:test";
import type { BucketDraft, BucketIndex, DirectoryEntry } from "../types";
import { generateKeyPair, verifySignature } from "./keys";
import { canonicalStringify, createBucketIndex, createBucketPointer, createManifest } from "./manifest";

describe("Manifest System", () => {
  test("should create a verifiable signed manifest", () => {
    // 1. Setup the Identity
    const keys = generateKeyPair();
    const domain = "neusnet.org";

    // 1. Create the "docs" directory index first
    const docsIndex: BucketIndex = {
      bucket_id: "root",
      path: "/docs",
      entries: [
        {
          name: "intro.md",
          type: "file",
          hash: "sha256:abc", // The file content hash
          size: 100,
          mime_type: "text/markdown",
          count: 1,
          modified: new Date().toISOString()
        }
      ]
    };
    // 2. In a real scenario, you'd store docsIndex and get its hash.
    // For the test, we mock the hash of the "docs" directory itself.
    const docsDirectoryHash = "sha256:mock-docs-index-hash";
    // 3. Now create the Root Index
    const rootEntries: DirectoryEntry[] = [
      {
        name: "docs",
        type: "directory",
        hash: docsDirectoryHash, // Points to the docsIndex blob
        size: 100, // Recursive size of the folder
        count: 1,
        modified: new Date().toISOString()
      },
      {
        name: "README.md",
        type: "file",
        hash: "sha256:123",
        size: 200,
        mime_type: "text/markdown",
        count: 1,
        modified: new Date().toISOString()
      }
    ];

    const draft: BucketDraft = {
      id: "root",
      path: "/",
      entries: rootEntries
    };

    const index = createBucketIndex(draft);
    const bucketPointers = [createBucketPointer(index, "sha256:dummy", draft)];

    // 3. Act: Generate the Manifest
    const manifest = createManifest(domain, bucketPointers, keys.privateKey);

    // 4. Verification: Domain and Version
    expect(manifest.spec_version).toBe("1.0");
    expect(manifest.domain).toBe(domain);

    // 5. Verification: Content Structure
    expect(manifest.content.buckets.length).toBe(1);

    const bucket = manifest.content.buckets[0]!;
    // Ensure sorting moved README.md (starts with /R) ahead of /docs (starts with /d)
    expect(index.entries[0]!.name).toBe("README.md");
    expect(bucket.file_count).toBe(2);

    // 6. Verification: Cryptographic Signature
    console.log("Manifest:", manifest);
    const signatureHex = manifest.signature;
    const contentJson = canonicalStringify(manifest.content);
    const signatureBytes = Uint8Array.from(Buffer.from(signatureHex, 'hex'));
    const isValid = verifySignature(signatureBytes, contentJson, keys.publicKey);

    expect(isValid).toBe(true);
    console.log("Manifest verified with key:", Buffer.from(keys.publicKey).toString('hex'));
  });
});
