import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import { join } from "path";
import { mirrorAction } from "../../src/cli/mirror/mirror";
import { publishAction } from "../../src/cli/publish/publish";
import { buildContext, startNode } from "../../src/server/daemon";

describe("Mirror Simulation: Miku to Kaito", () => {
  const TEST_ROOT = "/tmp/test-mirror-simulation";
  const MIKU_STORAGE = join(TEST_ROOT, "miku_storage");
  const KAITO_STORAGE = join(TEST_ROOT, "kaito_storage");
  const MIKU_SOURCE = join(TEST_ROOT, "miku_source");

  const MIKU_PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const MIKU_PUB = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
  const MIKU_DOMAIN = "miku.voc";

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
      // Give the server a moment to close
      await new Promise(r => setTimeout(r, 100));
    }
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
  });

  it("should successfully mirror data from miku.voc to kaito.voc", async () => {
    // 1. Setup Miku's content
    await writeFile(join(MIKU_SOURCE, "index.html"), "<h1>Miku's Home</h1>");
    await writeFile(join(MIKU_SOURCE, "hello.txt"), "Hello Kaito!");

    // 2. Miku publishes her content
    await publishAction(MIKU_SOURCE, {
      bucket: "root",
      path: "/",
      storageRoot: MIKU_STORAGE,
      domain: MIKU_DOMAIN,
      key: MIKU_PRIV
    });

    // 3. Start Miku's node
    const context = await buildContext(join(MIKU_STORAGE, "neusnet.manifest.json"), MIKU_STORAGE);
    mikuServer = await startNode(0, context, MIKU_STORAGE);
    const mikuPort = mikuServer.port;

    // 4. Kaito mirrors Miku
    await mirrorAction(MIKU_DOMAIN, KAITO_STORAGE, {
      peer: `http://localhost:${mikuPort}`,
      key: MIKU_PUB
    });

    // 5. Verify Kaito's storage
    const mirroredManifestPath = join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "neusnet.manifest.json");
    expect(existsSync(mirroredManifestPath)).toBe(true);

    const kaitoManifest = JSON.parse(await readFile(mirroredManifestPath, "utf-8"));
    expect(kaitoManifest.domain).toBe(MIKU_DOMAIN);
    expect(kaitoManifest.signature).toBeDefined();

    // 6. Verify Kaito has the blobs
    const indexHash = kaitoManifest.content.buckets[0].index_hash.split(":")[1];
    const shard = indexHash.substring(0, 2);
    const blobPath = join(KAITO_STORAGE, "pool", "sha256", shard, indexHash.substring(2, 4), indexHash.substring(4, 6), indexHash);
    expect(existsSync(blobPath)).toBe(true);

    // 7. Verify Kaito's Virtual Filesystem (VFS)
    const vfsPath = join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "virtual", "index.html");
    expect(existsSync(vfsPath)).toBe(true);
    const content = await readFile(vfsPath, "utf-8");
    expect(content).toBe("<h1>Miku's Home</h1>");

    const helloPath = join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "virtual", "hello.txt");
    expect(existsSync(helloPath)).toBe(true);
    const helloContent = await readFile(helloPath, "utf-8");
    expect(helloContent).toBe("Hello Kaito!");
  });

  it("should successfully mirror data published to the literal root using --root flag", async () => {
    // 1. Setup Miku's root content
    const ROOT_FILE = join(MIKU_SOURCE, "root_file.txt");
    await writeFile(ROOT_FILE, "I am at the root!");

    // 2. Miku publishes to literal root
    await publishAction(MIKU_SOURCE, {
      bucket: "site",
      path: "/",
      storageRoot: MIKU_STORAGE,
      domain: MIKU_DOMAIN,
      key: MIKU_PRIV,
      root: true // This is the new flag
    });

    // 3. Start Miku's node
    const context = await buildContext(join(MIKU_STORAGE, "neusnet.manifest.json"), MIKU_STORAGE);
    mikuServer = await startNode(0, context, MIKU_STORAGE);
    const mikuPort = mikuServer.port;

    // 4. Kaito mirrors Miku
    await mirrorAction(MIKU_DOMAIN, KAITO_STORAGE, {
      peer: `http://localhost:${mikuPort}`,
      key: MIKU_PUB
    });

    // 5. Verify Kaito's Virtual Filesystem (VFS)
    const vfsPath = join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "virtual", "root_file.txt");
    expect(existsSync(vfsPath)).toBe(true);
    const content = await readFile(vfsPath, "utf-8");
    expect(content).toBe("I am at the root!");

    // Verify there is no "site" directory (ghost folder)
    const ghostPath = join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "virtual", "site");
    expect(existsSync(ghostPath)).toBe(false);
  });
});
