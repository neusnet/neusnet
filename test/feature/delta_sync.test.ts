import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import { join } from "path";
import { mirrorAction } from "../../src/cli/mirror/mirror";
import { publishAction } from "../../src/cli/publish/publish";
import { buildContext, startNode } from "../../src/server/daemon";

describe("Delta Sync: Partial Domain Mirroring", () => {
  const TEST_ROOT = "/tmp/test-delta-sync";
  const MIKU_STORAGE = join(TEST_ROOT, "miku_storage");
  const KAITO_STORAGE = join(TEST_ROOT, "kaito_storage");
  const MIKU_SOURCE = join(TEST_ROOT, "miku_source");

  const MIKU_PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const MIKU_PUB = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
  const MIKU_DOMAIN = "miku.com";

  let mikuServer: any;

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

  it("should sync only a specific sub-folder in a specific bucket", async () => {
    // 1. Setup Miku's content with multiple folders
    const musicDir = join(MIKU_SOURCE, "Indie", "Dakku");
    const otherDir = join(MIKU_SOURCE, "other");
    await mkdir(musicDir, { recursive: true });
    await mkdir(otherDir, { recursive: true });

    await writeFile(join(musicDir, "song1.mp3"), "fake music content 1");
    await writeFile(join(musicDir, "song2.mp3"), "fake music content 2");
    await writeFile(join(otherDir, "ignore.me"), "should not be synced");

    // 2. Miku publishes her content to 'music' bucket
    await publishAction(MIKU_SOURCE, {
      bucket: "music",
      path: "/",
      storageRoot: MIKU_STORAGE,
      domain: MIKU_DOMAIN,
      key: MIKU_PRIV
    });

    // 3. Start Miku's node
    const context = await buildContext(join(MIKU_STORAGE, "neusnet.manifest.json"), MIKU_STORAGE);
    mikuServer = await startNode(0, context, MIKU_STORAGE);
    const mikuPort = mikuServer.port;

    // 4. Kaito mirrors ONLY music/Indie/Dakku
    await mirrorAction(MIKU_DOMAIN, KAITO_STORAGE, {
      peer: `http://localhost:${mikuPort}`,
      key: MIKU_PUB,
      at: "music/Indie/Dakku",
      skipVerify: true
    });

    // 5. Verify Kaito's Virtual Filesystem (VFS)
    // Successful sync should have these files
    const song1Path = join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "virtual", "music", "Indie", "Dakku", "song1.mp3");
    const song2Path = join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "virtual", "music", "Indie", "Dakku", "song2.mp3");

    expect(existsSync(song1Path)).toBe(true);
    expect(existsSync(song2Path)).toBe(true);

    // 6. Verify Kaito DOES NOT have the 'other' folder blobs
    // Verify VFS path for the other file
    const otherPath = join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "virtual", "music", "other", "ignore.me");
    expect(existsSync(otherPath)).toBe(false);

    const song1Content = await readFile(song1Path, "utf-8");
    expect(song1Content).toBe("fake music content 1");
  });

  it("should isolate sync to the requested subtree", async () => {
    // Create a deep tree
    await mkdir(join(MIKU_SOURCE, "a", "b", "c"), { recursive: true });
    await mkdir(join(MIKU_SOURCE, "a", "x", "y"), { recursive: true });
    await writeFile(join(MIKU_SOURCE, "a", "b", "c", "target.txt"), "TARGET");
    await writeFile(join(MIKU_SOURCE, "a", "x", "y", "sibling.txt"), "SIBLING");

    await publishAction(MIKU_SOURCE, {
      bucket: "root",
      path: "/",
      storageRoot: MIKU_STORAGE,
      domain: MIKU_DOMAIN,
      key: MIKU_PRIV
    });

    const context = await buildContext(join(MIKU_STORAGE, "neusnet.manifest.json"), MIKU_STORAGE);
    mikuServer = await startNode(0, context, MIKU_STORAGE);

    // Sync ONLY a/b/c
    await mirrorAction(MIKU_DOMAIN, KAITO_STORAGE, {
      peer: `http://localhost:${mikuServer.port}`,
      key: MIKU_PUB,
      at: "a/b/c",
      skipVerify: true
    });

    // Check target
    expect(existsSync(join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "virtual", "a", "b", "c", "target.txt"))).toBe(true);

    // Check sibling - should NOT be there
    expect(existsSync(join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "virtual", "a", "x", "y", "sibling.txt"))).toBe(false);
    expect(existsSync(join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "virtual", "a", "x"))).toBe(false);
  });
});
