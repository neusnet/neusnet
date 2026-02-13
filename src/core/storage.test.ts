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

        // 2. The Action: We take a physical file (sourceFile) and "ingest" it.
        // This calculates the hash, moves it to the pool, and returns metadata.
        const meta = await storeContent(sourceFile, tempRoot, virtualPath);

        // 3. Verification - Metadata:
        // We ensure the metadata reflects our 'virtualPath', not the physical name.
        expect(meta.path).toBe(virtualPath);
        expect(meta.hash).toBe(`sha256:${expectedHash}`);
        expect(meta.size).toBe(dummyContent.length);

        // 4. Verification - Physical Storage:
        // We verify that the file was correctly 'sharded' into the pool by its hash.
        // This is where deduplication happens!
        const poolPath = getPoolPath(expectedHash, tempRoot);
        const storedContent = await readFile(poolPath, "utf-8");

        expect(storedContent).toBe(dummyContent);
        console.log(`File stored successfully at: ${poolPath}`);
    });

    test("should generate correct sharded path", () => {
        const hash = "abcdef1234567890";
        const poolPath = getPoolPath(hash, "/var/neusnet");

        // Verify the Sharding pattern (ab/cd/ef)
        expect(poolPath).toBe("/var/neusnet/pool/sha256/ab/cd/ef/abcdef1234567890");
    });
});