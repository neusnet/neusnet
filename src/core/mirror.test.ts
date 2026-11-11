import { afterEach, beforeEach, describe, expect, test, spyOn } from "bun:test";
import { existsSync } from "fs";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import { getPoolPath } from "./storage";
import { calculateHash } from "./hash";
import { blobUrl, clearBlobTemplateCache, downloadBlob, fetchAndVerifyManifest, saveMirroredManifest, removeMirroredData, resolvePathToEntry, resolvePathToHash, syncBucket } from "./mirror";
import { generateKeyPair, signMessage } from "./keys";
import { canonicalStringify } from "./manifest";
import * as storage from "./storage";
import { NODE_DESCRIPTOR_PATH, manifestRelayPath } from "./constants";

/** Mocks fetch for a peer whose node descriptor announces `blobs`; every other request goes to `handler`. */
function mockFetch(handler: (url: any, options?: any) => any, blobs = "/neus/sha256/{hash}") {
  return spyOn(globalThis, "fetch").mockImplementation((async (url: any, options?: any) =>
    String(url).endsWith(NODE_DESCRIPTOR_PATH)
      ? new Response(JSON.stringify({ spec_version: "1.0", blobs }))
      : handler(url, options)) as any);
}

describe("Resilient Sync Engine (mirror.ts)", () => {
  const testDir = join(import.meta.dir, "../../test/mirror-temp");
  let fetchSpy: any;
  let loadIndexSpy: any;
  let getPoolPathSpy: any;

  beforeEach(async () => {
    await mkdir(testDir, { recursive: true });
    clearBlobTemplateCache();
    if (fetchSpy) fetchSpy.mockRestore();
  });

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
    if (fetchSpy) fetchSpy.mockRestore();
    if (loadIndexSpy) loadIndexSpy.mockRestore();
    if (getPoolPathSpy) getPoolPathSpy.mockRestore();
  });

  test("Retry Loop: retries blob downloads on network failure", async () => {
     let attempts = 0;
     fetchSpy = mockFetch((async (url: any) => {
       attempts++;
       if (attempts <= 2) {
           throw new TypeError("Network Error");
       }
       return new Response("Blob Content"); // Success on 3rd attempt
     }) as any);

     const validHash = calculateHash(new TextEncoder().encode("Blob Content"));
     await downloadBlob(validHash, "http://test", testDir);
     expect(attempts).toBe(3);
     
     const poolPath = getPoolPath(validHash, testDir);
     const content = await Bun.file(poolPath).text();
     expect(content).toBe("Blob Content");
  });

  test("Node descriptor: blobs are fetched where the peer announces, cached per origin", async () => {
    const requested: string[] = [];
    fetchSpy = mockFetch((url: any) => {
      requested.push(String(url));
      return new Response("Blob Content");
    }, "/files/{hash}");

    const first = calculateHash(new TextEncoder().encode("Blob Content"));
    await downloadBlob(first, "http://test", testDir);
    await downloadBlob(first, "http://test/", testDir);

    expect(requested).toEqual([`http://test/files/${first}`, `http://test/files/${first}`]);
    const descriptorFetches = fetchSpy.mock.calls.filter((c: any[]) => String(c[0]).endsWith(NODE_DESCRIPTOR_PATH));
    expect(descriptorFetches.length).toBe(1);
  });

  test("Node descriptor: an absolute template points blobs at another host", async () => {
    const requested: string[] = [];
    fetchSpy = mockFetch((url: any) => {
      requested.push(String(url));
      return new Response("Blob Content");
    }, "https://cdn.example/b/{hash}");

    const hash = calculateHash(new TextEncoder().encode("Blob Content"));
    await downloadBlob(hash, "http://test", testDir);
    expect(requested).toEqual([`https://cdn.example/b/${hash}`]);
  });

  test("Node descriptor: required, and never cached when missing", async () => {
    let descriptorCalls = 0;
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async () => {
      descriptorCalls++;
      return new Response("Not found", { status: 404 });
    }) as any);

    const hash = calculateHash(new TextEncoder().encode("x"));
    await expect(downloadBlob(hash, "http://test", testDir)).rejects.toThrow("Peer has no node descriptor");
    await expect(downloadBlob(hash, "http://test", testDir)).rejects.toThrow("Peer has no node descriptor");
    expect(descriptorCalls).toBe(2);
  });

  test("blobUrl: rejects a non-http blob location from an untrusted descriptor", () => {
    expect(() => blobUrl("file:///etc/{hash}", "http://test", "abc")).toThrow("non-http");
    expect(() => blobUrl("javascript:{hash}", "http://test", "abc")).toThrow("non-http");
    expect(blobUrl("/neus/sha256/{hash}", "http://test", "abc")).toBe("http://test/neus/sha256/abc");
  });

  test("Range Header Logic: resumes partial downloads", async () => {
    let attempts = 0;
    fetchSpy = mockFetch((async (url: any, options: any) => {
      attempts++;
      expect(options?.headers?.Range).toBe("bytes=4-");
      return new Response("2Content", { status: 206 }); // 206 Partial Content
    }) as any);

    const validHash = calculateHash(new TextEncoder().encode("Part2Content"));
    const poolPath = getPoolPath(validHash, testDir);
    const tmpPath = join(testDir, "tmp", `download-${validHash}`);
    await mkdir(join(tmpPath, ".."), { recursive: true });

    // Simulate an interrupted download by writing just "Part"
    await writeFile(tmpPath, "Part");

    // This should detect the existing tmp file, send Range header, and stitch the rest
    await downloadBlob(validHash, "http://test", testDir);

    expect(attempts).toBe(1);

    const content = await Bun.file(poolPath).text();
    expect(content).toBe("Part2Content");
    expect(existsSync(tmpPath)).toBe(false);
  });

  test("Integrity: rejects a blob whose content doesn't match its hash, without retrying", async () => {
    let attempts = 0;
    fetchSpy = mockFetch((async () => {
      attempts++;
      return new Response("Poisoned Content");
    }) as any);

    const validHash = calculateHash(new TextEncoder().encode("Expected Content"));

    await expect(downloadBlob(validHash, "http://test", testDir)).rejects.toThrow("Merkle Integrity Violation");
    expect(attempts).toBe(1);
    expect(existsSync(getPoolPath(validHash, testDir))).toBe(false);
    expect(existsSync(join(testDir, "tmp", `download-${validHash}`))).toBe(false);
  });

  test("Interrupted download leaves nothing in the pool, then resumes and verifies", async () => {
    fetchSpy = mockFetch((async () => {
      // Body errors out after the first chunk, like a dropped connection
      let sent = false;
      const body = new ReadableStream({
        pull(controller) {
          if (sent) return controller.error(new TypeError("Connection reset"));
          sent = true;
          controller.enqueue(new TextEncoder().encode("Part"));
        }
      });
      return new Response(body);
    }) as any);

    const validHash = calculateHash(new TextEncoder().encode("Part2Content"));

    await expect(downloadBlob(validHash, "http://test", testDir, { maxRetries: 1 })).rejects.toThrow();
    expect(existsSync(getPoolPath(validHash, testDir))).toBe(false);
    expect(await Bun.file(join(testDir, "tmp", `download-${validHash}`)).text()).toBe("Part");

    // Next run picks up the tmp file and fetches only the rest
    fetchSpy.mockRestore();
    fetchSpy = mockFetch((async (url: any, options: any) => {
      expect(options?.headers?.Range).toBe("bytes=4-");
      return new Response("2Content", { status: 206 });
    }) as any);

    await downloadBlob(validHash, "http://test", testDir);
    expect(await Bun.file(getPoolPath(validHash, testDir)).text()).toBe("Part2Content");
  });

  test("fetchAndVerifyManifest: handles valid and invalid signatures", async () => {
    const keyPair = generateKeyPair();
    const badKeyPair = generateKeyPair();

    const mockContent = { 
      domain: "test.com", 
      updated: "2026-03-14T00:00:00Z",
      format_version: "1.0",
      metadata: { title: "Test", timestamp: 1234, updated: "2026-03-14T00:00:00Z" },
      stats: { total_size: 100, file_count: 1 },
      relays: [],
      buckets: []
    };
    const sigBytes = signMessage(canonicalStringify(mockContent), keyPair.privateKey);
    
    const mockManifest = {
      spec_version: "1.0",
      domain: "test.com",
      content: mockContent,
      signature: Buffer.from(sigBytes).toString("hex")
    };

    fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async () => {
      return new Response(JSON.stringify(mockManifest), { status: 200 });
    }) as any);

    // 1. Valid Signature
    const manifest = await fetchAndVerifyManifest("test.com", "http://test", keyPair.publicKey);
    expect(manifest.domain).toBe("test.com");

    // 2. Invalid Signature (throws)
    let errorCaught = false;
    try {
      await fetchAndVerifyManifest("test.com", "http://test", badKeyPair.publicKey);
    } catch(e) {
      errorCaught = true;
    }
    expect(errorCaught).toBe(true);

    // 3. Domain mismatch (unsigned field): rejected even when verification is skipped
    await expect(fetchAndVerifyManifest("other.com", "http://test", keyPair.publicKey)).rejects.toThrow("Domain mismatch");
    await expect(fetchAndVerifyManifest("other.com", "http://test", undefined, { skipVerify: true })).rejects.toThrow("Domain mismatch");
  });

  test("fetchAndVerifyManifest: asks for the canonical domain form", async () => {
    const requested: string[] = [];
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (url: any) => {
      requested.push(String(url));
      return new Response("Not found", { status: 404 });
    }) as any);

    for (const input of ["Example.COM", "example.com.", " example.com ", "bücher.example"]) {
      await expect(fetchAndVerifyManifest(input, "http://test", undefined, { skipVerify: true })).rejects.toThrow("peer does not carry");
    }
    expect(requested).toEqual([
      `http://test${manifestRelayPath("example.com")}`,
      `http://test${manifestRelayPath("example.com")}`,
      `http://test${manifestRelayPath("example.com")}`,
      `http://test${manifestRelayPath("xn--bcher-kva.example")}`,
    ]);

    await expect(fetchAndVerifyManifest("", "http://test", undefined, { skipVerify: true })).rejects.toThrow("Invalid domain");
  });

  test("fetchAndVerifyManifest: asks only the relay route", async () => {
    const mockManifest = { spec_version: "1.0", domain: "test.com", content: {}, signature: "" };
    let requested: string[] = [];
    const mockPeer = (relay: Response) => spyOn(globalThis, "fetch").mockImplementation((async (url: any) => {
      requested.push(String(url));
      return relay;
    }) as any);

    // 1. Peer serves the domain
    fetchSpy = mockPeer(new Response(JSON.stringify(mockManifest), { status: 200 }));
    const manifest = await fetchAndVerifyManifest("test.com", "http://test", undefined, { skipVerify: true });
    expect(manifest.domain).toBe("test.com");
    expect(requested).toEqual([`http://test${manifestRelayPath("test.com")}`]);
    fetchSpy.mockRestore();

    // 2. Peer doesn't carry the domain (404): no second request
    requested = [];
    fetchSpy = mockPeer(new Response("Not found", { status: 404 }));
    await expect(fetchAndVerifyManifest("test.com", "http://test", undefined, { skipVerify: true })).rejects.toThrow("peer does not carry test.com");
    expect(requested).toHaveLength(1);
    fetchSpy.mockRestore();

    // 3. Rejected domain (400)
    requested = [];
    fetchSpy = mockPeer(new Response("Invalid domain", { status: 400 }));
    await expect(fetchAndVerifyManifest("test.com", "http://test", undefined, { skipVerify: true })).rejects.toThrow("HTTP 400");
    expect(requested).toHaveLength(1);
  });

  test("saveMirroredManifest and removeMirroredData", async () => {
      const mockManifest = {
        spec_version: "1.0",
        domain: "test.com",
        content: { buckets: [] },
        signature: "123"
      } as any;

      await saveMirroredManifest(testDir, mockManifest);
      const manifestPath = join(testDir, "mirror/test.com/manifest.json");
      expect(await Bun.file(manifestPath).exists()).toBe(true);

      await removeMirroredData("test.com", testDir);
      expect(await Bun.file(manifestPath).exists()).toBe(false);
  });

  test("resolvePathToHash and syncBucket navigate virtual structure", async () => {
     // Mock loadBucketIndex
     // Real hashes: downloads are verified, so each blob must hash to its name
     const hashOf = (data: string) => calculateHash(new TextEncoder().encode(data));
     const rootHash = hashOf("root");
     const subHash = hashOf("sub");
     const fileHash = hashOf("file");
     const blobs = new Map([[rootHash, "root"], [subHash, "sub"], [fileHash, "file"]]);

     loadIndexSpy = spyOn(storage, "loadBucketIndex").mockImplementation(async (hash: string) => {
       if (hash === rootHash) {
         return {
           entries: [{ name: "folder", type: "directory", hash: subHash, size: 50, count: 1, modified: "2026-03-14T00:00:00Z" }]
         } as any;
       }
       if (hash === subHash) {
         return {
           entries: [{ name: "file.txt", type: "file", hash: fileHash, size: 50, count: 1, mime_type: "text/plain", modified: "2026-03-14T00:00:00Z" }]
         } as any;
       }
       throw new Error("mock hash not found");
     });

     // Mock downloadBlob to just create empty files indicating success
     getPoolPathSpy = spyOn(storage, "getPoolPath"); // Keep it functional
     
     const downloads: string[] = [];
     fetchSpy = mockFetch((async (url: string) => {
        // Mock a 200 OK serving the blob named in the URL
        downloads.push(url);
        return new Response(blobs.get(url.split("/").pop()!), { status: 200 });
     }) as any);

     const resolved = await resolvePathToHash(rootHash, "/folder", "http://test", testDir);
     expect(resolved).toBe(subHash);

     const bucketDesc = { id: "default", path: "", index_hash: rootHash, participation: "public" };
      const stats = await syncBucket("test.com", bucketDesc as any, ["http://test"], testDir);
     expect(stats.total).toBe(2); // One folder, one file
  });

  test("path resolution never descends into a file as if it were a directory", async () => {
    // A file blob whose bytes are a valid index: loading it as one would succeed, so only the type check stops it
    const inner = await storage.commitBucketIndex(
      { bucket_id: "x", path: "x", entries: [] },
      testDir
    );
    const root = await storage.commitBucketIndex(
      { bucket_id: "root", path: "/", entries: [{ name: "big.bin", type: "file", hash: inner, size: 1, count: 1, modified: "2026-03-14T00:00:00Z" }] },
      testDir
    );
    loadIndexSpy = spyOn(storage, "loadBucketIndex");

    expect(await resolvePathToEntry(root, "big.bin/x", testDir)).toBeNull();
    await expect(resolvePathToHash(root, "big.bin/x", "", testDir)).rejects.toThrow("is a file, not a directory");
    // Only the root index was loaded, never the file blob
    expect(loadIndexSpy).toHaveBeenCalledTimes(2);

    // A file may still end the path
    expect((await resolvePathToEntry(root, "big.bin", testDir))?.type).toBe("file");
    expect(await resolvePathToHash(root, "big.bin", "", testDir)).toBe(inner);
  });
});
