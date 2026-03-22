import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, rm } from "fs/promises";
import { join } from "path";
import { mirrorAction } from "../../src/cli/mirror/mirror";
import { publishAction } from "../../src/cli/publish/publish";
import { buildContext, startNode } from "../../src/server/daemon";

describe("Mirror Memory Regression: Large Blob Sync", () => {
  const TEST_ROOT = "/tmp/test-mirror-memory";
  const MIKU_STORAGE = join(TEST_ROOT, "miku_storage");
  const KAITO_STORAGE = join(TEST_ROOT, "kaito_storage");
  const MIKU_SOURCE = join(TEST_ROOT, "miku_source");

  const MIKU_PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const MIKU_PUB = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
  const MIKU_DOMAIN = "miku.voc";

  let mikuServer: any;
  const MIKU_PORT = 22155; // Changed from 22125 to avoid collisions with the active docker containers

  beforeEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
    await mkdir(MIKU_STORAGE, { recursive: true });
    await mkdir(KAITO_STORAGE, { recursive: true });
    await mkdir(MIKU_SOURCE, { recursive: true });
  });

  afterEach(async () => {
    if (mikuServer) {
      mikuServer.stop();
      await new Promise(r => setTimeout(r, 100));
    }
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
  });

  it("should mirror a massive blob through streaming (Proof by non-crash)", async () => {

    // 1. Create a 500MB file
    // Buffering this, a 32GB machine might survive, but it will be noticeable.
    // On the test environment, mirroring should complete without a massive spike.
    const LARGE_FILE_SIZE = 500 * 1024 * 1024;

    // Stream to write the large file to disk without buffering IT in the test either
    const writer = Bun.file(join(MIKU_SOURCE, "massive.blob")).writer();
    const chunk = Buffer.alloc(1024 * 1024, "A");
    for (let i = 0; i < 500; i++) {
      writer.write(chunk);
    }
    writer.end();

    // 2. Miku publishes
    await publishAction(MIKU_SOURCE, {
      bucket: "massive-data",
      path: "/",
      storageRoot: MIKU_STORAGE,
      domain: MIKU_DOMAIN,
      key: MIKU_PRIV
    });

    // 3. Start Miku's node
    const context = await buildContext(join(MIKU_STORAGE, "neusnet.manifest.json"), MIKU_STORAGE);
    mikuServer = await startNode(MIKU_PORT, context, MIKU_STORAGE);

    // 4. Kaito mirrors Miku
    console.log(`🚀 Starting massive 500MB mirror...`);
    const startTime = Date.now();

    await mirrorAction(MIKU_DOMAIN, KAITO_STORAGE, {
      peer: `http://localhost:${MIKU_PORT}`,
      key: MIKU_PUB
    });

    const duration = (Date.now() - startTime) / 1000;
    console.log(`✅ Massive mirror completed in ${duration.toFixed(2)}s`);

    // Verify file exists and has correct size
    const mirroredBlobPath = join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "virtual", "massive-data", "massive.blob");
    expect(existsSync(mirroredBlobPath)).toBe(true);
    const stats = await Bun.file(mirroredBlobPath).stat();
    expect(stats.size).toBe(LARGE_FILE_SIZE);
  }, 30000);
});
