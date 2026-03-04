import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, rm } from "fs/promises";
import { join } from "path";
import { mirrorAction } from "../../src/cli/mirror/mirror";
import { publishAction } from "../../src/cli/publish/publish";
import { buildContext, startNode } from "../../src/server/daemon";

describe("Mirror Memory Regression: Large Blob Sync", () => {
  const TEST_ROOT = "/tmp/test-mirror-memory";
  const ALICE_STORAGE = join(TEST_ROOT, "alice_storage");
  const BOB_STORAGE = join(TEST_ROOT, "bob_storage");
  const ALICE_SOURCE = join(TEST_ROOT, "alice_source");

  const ALICE_PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const ALICE_PUB = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
  const ALICE_DOMAIN = "alice.com";

  let aliceServer: any;
  const ALICE_PORT = 22125;

  beforeEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
    await mkdir(ALICE_STORAGE, { recursive: true });
    await mkdir(BOB_STORAGE, { recursive: true });
    await mkdir(ALICE_SOURCE, { recursive: true });
  });

  afterEach(async () => {
    if (aliceServer) {
      aliceServer.stop();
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
    const writer = Bun.file(join(ALICE_SOURCE, "massive.blob")).writer();
    const chunk = Buffer.alloc(1024 * 1024, "A");
    for (let i = 0; i < 500; i++) {
      writer.write(chunk);
    }
    writer.end();

    // 2. Alice publishes
    await publishAction(ALICE_SOURCE, {
      bucket: "massive-data",
      path: "/",
      storageRoot: ALICE_STORAGE,
      domain: ALICE_DOMAIN,
      key: ALICE_PRIV
    });

    // 3. Start Alice's node
    const context = await buildContext(join(ALICE_STORAGE, "neusnet.manifest.json"), ALICE_STORAGE);
    aliceServer = await startNode(ALICE_PORT, context, ALICE_STORAGE);

    // 4. Bob mirrors Alice
    console.log(`🚀 Starting massive 500MB mirror...`);
    const startTime = Date.now();

    await mirrorAction(ALICE_DOMAIN, BOB_STORAGE, {
      peer: `http://localhost:${ALICE_PORT}`,
      key: ALICE_PUB
    });

    const duration = (Date.now() - startTime) / 1000;
    console.log(`✅ Massive mirror completed in ${duration.toFixed(2)}s`);

    // Verify file exists and has correct size
    const mirroredBlobPath = join(BOB_STORAGE, "mirror", ALICE_DOMAIN, "virtual", "massive-data", "massive.blob");
    expect(existsSync(mirroredBlobPath)).toBe(true);
    const stats = await Bun.file(mirroredBlobPath).stat();
    expect(stats.size).toBe(LARGE_FILE_SIZE);
  }, 30000);
});
