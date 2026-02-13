import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import { calculateFileHash } from "./hash";

describe("Hashing Engine", () => {
    const testDir = join(import.meta.dir, "../../test/hash");

    beforeAll(async () => {
        await mkdir(testDir, { recursive: true });
    });

    afterAll(async () => {
        await rm(testDir, { recursive: true, force: true });
    });

    test("should correctly hash a standard string", async () => {
        const filePath = join(testDir, "hello.txt");
        const content = "Neusnet";
        // echo -n "Neusnet" | sha256sum
        const expected = "76757476a15e78828c98e620bd029e9ce3d0c57bbc532c7d75f7c9f11ba1830e";

        await writeFile(filePath, content);
        const hash = await calculateFileHash(filePath);

        expect(hash).toBe(expected);
    });

    test("should correctly hash an empty file", async () => {
        const filePath = join(testDir, "empty.txt");
        // echo -n "" | sha256sum (The standard empty SHA-256)
        const expected = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

        await writeFile(filePath, "");
        const hash = await calculateFileHash(filePath);

        expect(hash).toBe(expected);
    });
});