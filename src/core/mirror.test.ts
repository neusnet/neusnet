import { afterEach, beforeEach, describe, expect, test, spyOn } from "bun:test";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import { getPoolPath } from "./storage";
import { downloadBlob, fetchAndVerifyManifest, saveMirroredManifest, removeMirroredData, resolvePathToHash, syncBucket } from "./mirror";
import { generateKeyPair, signMessage } from "./keys";
import { canonicalStringify } from "./manifest";
import * as storage from "./storage";

describe("Resilient Sync Engine (mirror.ts)", () => {
  const testDir = join(import.meta.dir, "../../test/mirror-temp");
  let fetchSpy: any;
  let loadIndexSpy: any;
  let getPoolPathSpy: any;

  beforeEach(async () => {
    await mkdir(testDir, { recursive: true });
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
     fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (url: any) => {
       attempts++;
       if (attempts <= 2) {
           throw new TypeError("Network Error");
       }
       return new Response("Blob Content"); // Success on 3rd attempt
     }) as any);

     const validHash = "a".repeat(64);
     await downloadBlob(validHash, "http://test", testDir);
     expect(attempts).toBe(3);
     
     const poolPath = getPoolPath(validHash, testDir);
     const content = await Bun.file(poolPath).text();
     expect(content).toBe("Blob Content");
  });

  test("Range Header Logic: resumes partial downloads", async () => {
    let attempts = 0;
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (url: any, options: any) => {
      attempts++;
      expect(options?.headers?.Range).toBe("bytes=4-");
      return new Response("2Content", { status: 206 }); // 206 Partial Content
    }) as any);

    const validHash = "b".repeat(64);
    const poolPath = getPoolPath(validHash, testDir);
    await mkdir(join(poolPath, ".."), { recursive: true });
    
    // Simulate an interrupted download by writing just "Part"
    await writeFile(poolPath, "Part");

    // This should detect the existing file, send Range header, and stitch the rest
    await downloadBlob(validHash, "http://test", testDir);
    
    expect(attempts).toBe(1); 
    
    const content = await Bun.file(poolPath).text();
    expect(content).toBe("Part2Content");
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
  });

  test("saveMirroredManifest and removeMirroredData", async () => {
      const mockManifest = {
        spec_version: "1.0",
        domain: "test.com",
        content: { buckets: [] },
        signature: "123"
      } as any;

      await saveMirroredManifest(testDir, mockManifest);
      const manifestPath = join(testDir, "mirror/test.com/neusnet.manifest.json");
      expect(await Bun.file(manifestPath).exists()).toBe(true);

      await removeMirroredData("test.com", testDir);
      expect(await Bun.file(manifestPath).exists()).toBe(false);
  });

  test("resolvePathToHash and syncBucket navigate virtual structure", async () => {
     // Mock loadBucketIndex
     const rootHash = "a".repeat(64);
     const subHash = "b".repeat(64);
     const fileHash = "c".repeat(64);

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
     fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (url: string) => {
        // Mock a 200 OK for any blob fetch
        downloads.push(url);
        return new Response("mock_data", { status: 200 });
     }) as any);

     const resolved = await resolvePathToHash(rootHash, "/folder", "http://test", testDir);
     expect(resolved).toBe(subHash);

     const bucketDesc = { id: "default", path: "", index_hash: rootHash, participation: "public" };
      const stats = await syncBucket("test.com", bucketDesc as any, "http://test", testDir);
     expect(stats.total).toBe(2); // One folder, one file
  });
});
