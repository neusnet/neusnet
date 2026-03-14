import { afterEach, beforeEach, describe, expect, test, spyOn } from "bun:test";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import { getPoolPath } from "./storage";
import { downloadBlob } from "./mirror";

describe("Resilient Sync Engine (mirror.ts)", () => {
  const testDir = join(import.meta.dir, "../../test/mirror-temp");
  let fetchSpy: any;

  beforeEach(async () => {
    await mkdir(testDir, { recursive: true });
    if (fetchSpy) fetchSpy.mockRestore();
  });

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true });
    if (fetchSpy) fetchSpy.mockRestore();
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
});
