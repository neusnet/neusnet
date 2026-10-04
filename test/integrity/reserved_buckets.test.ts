import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { publishObject } from "../../src/core/publish";

describe("Reserved Buckets", () => {
  const testRoot = join(import.meta.dir, "..", "test-reserved");
  const sourceDir = join(testRoot, "source");
  const storageRoot = join(testRoot, "storage");

  beforeAll(async () => {
    if (existsSync(testRoot)) {
      await rm(testRoot, { recursive: true, force: true });
    }
    await mkdir(sourceDir, { recursive: true });
    await mkdir(storageRoot, { recursive: true });
    await Bun.write(join(sourceDir, "file.txt"), "hello");
  });

  afterAll(async () => {
    if (existsSync(testRoot)) {
      await rm(testRoot, { recursive: true, force: true });
    }
  });

  test("should block publishing to 'mirror' bucket", async () => {
    const dummyKey = new Uint8Array(32).fill(1);

    try {
      await publishObject(sourceDir, "directory", {
        domain: "test.local",
        privateKey: dummyKey,
        storageRoot: storageRoot,
        bucketId: "mirror", // Reserved
        virtualPath: "/mirror",
        ignoreList: new Set()
      });
      throw new Error("Should have failed");
    } catch (err: any) {
      expect(err.message).toContain("Protocol Violation: 'mirror' is a reserved bucket name");
    }
  });

  test("should allow publishing to non-reserved buckets", async () => {
    const dummyKey = new Uint8Array(32).fill(1);

    const result = await publishObject(sourceDir, "directory", {
      domain: "test.local",
      privateKey: dummyKey,
      storageRoot: storageRoot,
      bucketId: "assets", // Not reserved
      virtualPath: "/assets",
      ignoreList: new Set()
    });

    expect(result.hash).toBeDefined();
    expect(existsSync(join(storageRoot, "neusnet.manifest.json"))).toBe(true);
  });

  test("should block publishing a single file to 'mirror' bucket", async () => {
    const dummyKey = new Uint8Array(32).fill(1);
    const filePath = join(sourceDir, "standalone.iso");
    await Bun.write(filePath, "iso content");

    try {
      await publishObject(filePath, "file", {
        domain: "test.local",
        privateKey: dummyKey,
        storageRoot: storageRoot,
        bucketId: "mirror", // Reserved
        virtualPath: "/mirror",
        ignoreList: new Set()
      });
      throw new Error("Should have failed");
    } catch (err: any) {
      expect(err.message).toContain("Protocol Violation: 'mirror' is a reserved bucket name");
    }
  });
});
