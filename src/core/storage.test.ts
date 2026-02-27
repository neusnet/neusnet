import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import { join } from "path";
import { getPoolPath, storeContent } from "./storage";

describe("Storage System", () => {
  const tempRoot = join(import.meta.dir, "../../test/storage");
  const sourceFile = join(tempRoot, "source.txt");
  const dummyContent = "Neusnet: the internet collaborative again.";
  // echo -n "Neusnet: the internet collaborative again." | sha256sum
  const expectedHash = "1081b97f8183e0b9f07504f08dd8dcc94999dc645e072971273053c53673f089";

  beforeAll(async () => {
    // 1. Create a clean test environment
    await mkdir(tempRoot, { recursive: true });
    await writeFile(sourceFile, dummyContent);
  });

  afterAll(async () => {
    // 2. Clean up
    await rm(tempRoot, { recursive: true, force: true });
  });

  test("should store content in the correct pool structure", async () => {
    // 1. The Virtual Path: This is how the file will be identified in the
    // neus:// domain manifest. It doesn't have to match the local filename!
    const virtualPath = "docs/manifesto.txt";

    // 2. The Action: Ingest a physical file (sourceFile).
    // This calculates the hash, moves it to the pool, and returns metadata.
    const meta = await storeContent(sourceFile, tempRoot, virtualPath);

    // 3. Verification - Metadata:
    // Metadata reflects the 'virtualPath', not the physical name.
    expect(meta.path).toBe(virtualPath);
    expect(meta.hash).toBe(`sha256:${expectedHash}`);
    expect(meta.size).toBe(dummyContent.length);

    // 4. Verification - Physical Storage:
    // Verify that the file was correctly 'sharded' into the pool by its hash.
    // This is where deduplication happens!
    const poolPath = getPoolPath(expectedHash, tempRoot);
    const storedContent = await readFile(poolPath, "utf-8");

    expect(storedContent).toBe(dummyContent);
    console.log(`File stored successfully at: ${poolPath}`);
  });

  test("should generate correct sharded path", () => {
    const hash = "abcdef1234567890".padEnd(64, '0');
    const poolPath = getPoolPath(hash, "/var/neus");

    // Verify the Sharding pattern (ab/cd/ef)
    expect(poolPath).toBe(join("/var/neus", "pool", "sha256", "ab", "cd", "ef", hash));
  });

  test("SECURITY: should block path traversal and invalid hash formats", () => {
    const invalidHashes = [
      "../etc/passwd",                 // Classic traversal
      "abcdef/../../etc/passwd",        // Nested traversal
      "abc",                            // Too short
      "g".repeat(64),                   // Valid length, invalid hex (g)
      "1234".repeat(16) + "EXTRA",      // Too long
      "; rm -rf /",                     // Injection attempt
    ];

    for (const hash of invalidHashes) {
      expect(() => getPoolPath(hash, "/var/neus")).toThrow(/Security Violation|Invalid hash format/);
    }
  });
});
