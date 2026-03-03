import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import { join } from "path";
import { mirrorAction } from "../../src/cli/mirror/mirror";
import { publishAction } from "../../src/cli/publish/publish";
import { buildContext, startNode } from "../../src/server/daemon";

describe("Delta Sync: Partial Domain Mirroring", () => {
  const TEST_ROOT = "/tmp/test-delta-sync";
  const ALICE_STORAGE = join(TEST_ROOT, "alice_storage");
  const BOB_STORAGE = join(TEST_ROOT, "bob_storage");
  const ALICE_SOURCE = join(TEST_ROOT, "alice_source");

  const ALICE_PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const ALICE_PUB = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
  const ALICE_DOMAIN = "alice.com";

  let aliceServer: any;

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

  it("should sync only a specific sub-folder in a specific bucket", async () => {
    // 1. Setup Alice's content with multiple folders
    const musicDir = join(ALICE_SOURCE, "music", "Indie", "Dakku");
    const otherDir = join(ALICE_SOURCE, "other");
    await mkdir(musicDir, { recursive: true });
    await mkdir(otherDir, { recursive: true });

    await writeFile(join(musicDir, "song1.mp3"), "fake music content 1");
    await writeFile(join(musicDir, "song2.mp3"), "fake music content 2");
    await writeFile(join(otherDir, "ignore.me"), "should not be synced");

    // 2. Alice publishes her content to 'music' bucket
    await publishAction(ALICE_SOURCE, {
      bucket: "music",
      path: "/",
      storageRoot: ALICE_STORAGE,
      domain: ALICE_DOMAIN,
      key: ALICE_PRIV
    });

    // 3. Start Alice's node
    const context = await buildContext(join(ALICE_STORAGE, "neusnet.manifest.json"), ALICE_STORAGE);
    aliceServer = await startNode(0, context, ALICE_STORAGE);
    const alicePort = aliceServer.port;

    // 4. Bob mirrors ONLY music/Indie/Dakku
    await mirrorAction(ALICE_DOMAIN, BOB_STORAGE, {
      peer: `http://localhost:${alicePort}`,
      key: ALICE_PUB,
      bucket: "music",
      at: "music/Indie/Dakku",
      skipVerify: true
    });

    // 5. Verify Bob's Virtual Filesystem (VFS)
    // Successful sync should have these files
    const song1Path = join(BOB_STORAGE, "mirror", ALICE_DOMAIN, "virtual", "music", "music", "Indie", "Dakku", "song1.mp3");
    const song2Path = join(BOB_STORAGE, "mirror", ALICE_DOMAIN, "virtual", "music", "music", "Indie", "Dakku", "song2.mp3");

    expect(existsSync(song1Path)).toBe(true);
    expect(existsSync(song2Path)).toBe(true);

    // 6. Verify Bob DOES NOT have the 'other' folder blobs
    // Verify VFS path for the other file
    const otherPath = join(BOB_STORAGE, "mirror", ALICE_DOMAIN, "virtual", "music", "other", "ignore.me");
    expect(existsSync(otherPath)).toBe(false);

    const song1Content = await readFile(song1Path, "utf-8");
    expect(song1Content).toBe("fake music content 1");
  });

  it("should isolate sync to the requested subtree", async () => {
    // Create a deep tree
    await mkdir(join(ALICE_SOURCE, "a", "b", "c"), { recursive: true });
    await mkdir(join(ALICE_SOURCE, "a", "x", "y"), { recursive: true });
    await writeFile(join(ALICE_SOURCE, "a", "b", "c", "target.txt"), "TARGET");
    await writeFile(join(ALICE_SOURCE, "a", "x", "y", "sibling.txt"), "SIBLING");

    await publishAction(ALICE_SOURCE, {
      bucket: "root",
      path: "/",
      storageRoot: ALICE_STORAGE,
      domain: ALICE_DOMAIN,
      key: ALICE_PRIV
    });

    const context = await buildContext(join(ALICE_STORAGE, "neusnet.manifest.json"), ALICE_STORAGE);
    aliceServer = await startNode(0, context, ALICE_STORAGE);

    // Sync ONLY a/b/c
    await mirrorAction(ALICE_DOMAIN, BOB_STORAGE, {
      peer: `http://localhost:${aliceServer.port}`,
      key: ALICE_PUB,
      bucket: "root",
      at: "a/b/c",
      skipVerify: true
    });

    // Check target
    expect(existsSync(join(BOB_STORAGE, "mirror", ALICE_DOMAIN, "virtual", "a", "b", "c", "target.txt"))).toBe(true);

    // Check sibling - should NOT be there
    expect(existsSync(join(BOB_STORAGE, "mirror", ALICE_DOMAIN, "virtual", "a", "x", "y", "sibling.txt"))).toBe(false);
    expect(existsSync(join(BOB_STORAGE, "mirror", ALICE_DOMAIN, "virtual", "a", "x"))).toBe(false);
  });
});
