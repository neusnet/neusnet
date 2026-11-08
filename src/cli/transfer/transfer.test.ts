import { afterEach, beforeEach, describe, expect, test, spyOn } from "bun:test";
import { transferAction } from "./transfer";
import * as dnsPromises from "dns/promises";
import { generateKeyPair, signMessage } from "../../core/keys";
import { canonicalStringify } from "../../core/manifest";
import { calculateHash } from "../../core/hash";
import { clearBlobTemplateCache } from "../../core/mirror";
import { mkdir, rm } from "fs/promises";
import { join } from "path";
import { existsSync } from "fs";
import * as storage from "../../core/storage";
import type { Manifest, BucketIndex } from "../../types";

describe("Transfer Action", () => {
  let resolveTxtSpy: any;
  let fetchSpy: any;
  let originalEnv: any;
  let loadIndexSpy: any;
  
  beforeEach(() => {
    clearBlobTemplateCache();
    // Save process env
    originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "test"; // Ensure it throws instead of exiting

    // Mock DNS
    resolveTxtSpy = spyOn(dnsPromises, "resolveTxt").mockImplementation(async (domain) => {
      if (domain === "_neusnet.example.com") {
        return [["v=neus1; k=deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef"]];
      }
      throw new Error("NXDOMAIN");
    });

    // Mock global fetch to fail quickly when attempting to download the manifest
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async () => {
      return new Response("Not Found", { status: 404 });
    }) as any);
  });

  afterEach(() => {
    resolveTxtSpy.mockRestore();
    fetchSpy.mockRestore();
    process.env.NODE_ENV = originalEnv;
    // Restore storage mocks
    if (loadIndexSpy) loadIndexSpy.mockRestore();
  });

  test("uses DNS TXT records to resolve identity when no key or peer is provided", async () => {
    // Should fail at fetch layer, meaning it passed DNS lookup
    let errorCaught = false;
    try {
      await transferAction("neus://example.com/file", "/tmp/store", { output: "/tmp/out" });
    } catch (e: any) {
      errorCaught = true;
      expect(e.message).toContain("peer does not carry example.com");
    }

    expect(errorCaught).toBe(true);
    expect(resolveTxtSpy).toHaveBeenCalledWith("_neusnet.example.com");
    // It should construct the fetch URL properly based on the resolved domain (example.com -> http://example.com:22123)
    // Actually, transfer uses targetHost = peer || domain, so it fetches http://example.com:22123/neusnet.manifest.json
    expect(fetchSpy).toHaveBeenCalled();
    const fetchCall = fetchSpy.mock.calls[0][0];
    expect(fetchCall).toContain("example.com:22123");
  });

  test("fails if DNS TXT record does not exist", async () => {
    // Mock process.exit to avoid test crashing
    const exitSpy = spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`ProcessExited: ${code}`);
    });
    // Restore process env to non-test so it takes the exit(1) path just to verify?
    // Wait, the transfer.ts has process.exit(1) on DNS failure always, regardless of NODE_ENV!
    
    let errorCaught = false;
    try {
      await transferAction("neus://missing.com/file", "/tmp/store");
    } catch (e: any) {
      errorCaught = true;
      expect(e.message).toBe("ProcessExited: 1");
    }

    expect(errorCaught).toBe(true);
    expect(resolveTxtSpy).toHaveBeenCalledWith("_neusnet.missing.com");
    expect(fetchSpy).not.toHaveBeenCalled();

    exitSpy.mockRestore();
  });

  test("successfully transfers a file given a valid manifest and index", async () => {
    // 1. Generate identity
    const keypair = generateKeyPair();
    const pubKeyHex = Buffer.from(keypair.publicKey).toString("hex");

    resolveTxtSpy.mockImplementation(async (domain: string) => {
      if (domain === "_neusnet.valid.com") {
        return [[`v=neus1; k=${pubKeyHex}`]];
      }
      throw new Error("NXDOMAIN");
    });

    // 2. Create mock manifest and entries using strict types
    // Real hashes: downloads are verified, so each served blob must hash to its name
    const hashOf = (data: string) => calculateHash(new TextEncoder().encode(data));
    const mockContentHash = hashOf("root_index_blob");
    const mockFolderHash = hashOf("folder_index_blob");
    const mockFileHash = hashOf("Hello World");

    const mockContent = {
      domain: "valid.com",
      updated: "2026-03-14T00:00:00Z",
      format_version: "1.0",
      metadata: { title: "Test", timestamp: 1234, updated: "2026-03-14T00:00:00Z" },
      stats: { total_size: 100, file_count: 1 },
      relays: [],
      buckets: [
        {
          id: "default",
          path: "",
          index_hash: mockContentHash,
          participation: "public" as any,
          total_size: 50,
          file_count: 1
        }
      ]
    };
    const signatureBytes = signMessage(canonicalStringify(mockContent), keypair.privateKey);
    const mockManifest: Manifest = {
      spec_version: "1.0",
      domain: "valid.com",
      content: mockContent,
      signature: Buffer.from(signatureBytes).toString("hex")
    };

    const mockIndex: BucketIndex = {
      bucket_id: "default",
      path: "",
      entries: [
        {
          name: "folder",
          type: "directory",
          hash: mockFolderHash,
          size: 50,
          count: 1,
          modified: "2026-03-14T00:00:00Z"
        }
      ]
    };

    const mockFolderIndex: BucketIndex = {
      bucket_id: "default",
      path: "/folder", 
      entries: [
        {
          name: "hello.txt",
          type: "file",
          hash: mockFileHash,
          size: 50,
          count: 1,
          mime_type: "text/plain",
          modified: "2026-03-14T00:00:00Z"
        }
      ]
    };

    // 3. Mock the FlatBuffer index resolution so it returns the JSON objects directly
    loadIndexSpy = spyOn(storage, "loadBucketIndex").mockImplementation(async (hash: string) => {
      if (hash === mockContentHash) return mockIndex;
      if (hash === mockFolderHash) return mockFolderIndex;
      throw new Error("Index not found in mock store for hash: " + hash);
    });

    // 4. Mock the HTTP fetches for manifest and blobs
    fetchSpy.mockImplementation((async (url: string) => {
      if (url.endsWith("node.json")) {
        return new Response(JSON.stringify({ spec_version: "1.0", blobs: "/neus/sha256/{hash}" }), { status: 200 });
      } else if (url.includes("manifest.json")) {
        return new Response(JSON.stringify(mockManifest), { status: 200 });
      } else if (url.includes(mockContentHash)) {
         // Dummy index blobs: `transferAction` caches indexes via `ensureRemoteBlob`,
         // although it actually reads via the mocked `loadBucketIndex`.
         return new Response("root_index_blob", { status: 200 });
      } else if (url.includes(mockFolderHash)) {
         return new Response("folder_index_blob", { status: 200 });
      } else if (url.includes(mockFileHash)) {
        // Actual file content
        return new Response("Hello World", { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    }) as any);

    const outDir = "/tmp/neus-test-out";
    const storeDir = "/tmp/neus-test-store";
    await mkdir(outDir, { recursive: true });
    await mkdir(storeDir, { recursive: true });

    // 5. Run transferAction
    // Looking for neus://valid.com/folder/hello.txt
    await transferAction("neus://valid.com/folder/hello.txt", storeDir, { output: outDir });

    // 6. Verify file was written
    const targetFile = join(outDir, "hello.txt"); // It writes to targetHost relative
    expect(existsSync(targetFile)).toBe(true);
    const text = await Bun.file(targetFile).text();
    expect(text).toBe("Hello World");

    // Clean up
    await rm(storeDir, { recursive: true, force: true });
  });
});
