import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import { join } from "path";
import { mirrorAction } from "../../src/cli/mirror/mirror";
import { publishAction } from "../../src/cli/publish/publish";
import { buildContext, startNode } from "../../src/server/daemon";

describe("Mirror Simulation: Alice to Bob", () => {
  const TEST_ROOT = "/tmp/test-mirror-simulation";
  const ALICE_STORAGE = join(TEST_ROOT, "alice_storage");
  const BOB_STORAGE = join(TEST_ROOT, "bob_storage");
  const ALICE_SOURCE = join(TEST_ROOT, "alice_source");

  const ALICE_PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const ALICE_PUB = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
  const ALICE_DOMAIN = "alice.com";

  let aliceServer: any;
  const ALICE_PORT = 22124;

  beforeEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
    await mkdir(ALICE_STORAGE, { recursive: true });
    await mkdir(BOB_STORAGE, { recursive: true });
    await mkdir(ALICE_SOURCE, { recursive: true });
  });

  afterEach(async () => {
    if (aliceServer) {
      aliceServer.stop();
      // Give the server a moment to close
      await new Promise(r => setTimeout(r, 100));
    }
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
  });

  it("should successfully mirror data from alice.com to bob.com", async () => {
    // 1. Setup Alice's content
    await writeFile(join(ALICE_SOURCE, "index.html"), "<h1>Alice's Home</h1>");
    await writeFile(join(ALICE_SOURCE, "hello.txt"), "Hello Bob!");

    // 2. Alice publishes her content
    await publishAction(ALICE_SOURCE, {
      bucket: "root",
      path: "/",
      storageRoot: ALICE_STORAGE,
      domain: ALICE_DOMAIN,
      key: ALICE_PRIV
    });

    // 3. Start Alice's node
    const context = await buildContext(join(ALICE_STORAGE, "neusnet.manifest.json"), ALICE_STORAGE);
    aliceServer = await startNode(0, context, ALICE_STORAGE);
    const alicePort = aliceServer.port;

    // 4. Bob mirrors Alice
    await mirrorAction(ALICE_DOMAIN, BOB_STORAGE, {
      peer: `http://localhost:${alicePort}`,
      key: ALICE_PUB
    });

    // 5. Verify Bob's storage
    const mirroredManifestPath = join(BOB_STORAGE, "mirror", ALICE_DOMAIN, "neusnet.manifest.json");
    expect(existsSync(mirroredManifestPath)).toBe(true);

    const bobManifest = JSON.parse(await readFile(mirroredManifestPath, "utf-8"));
    expect(bobManifest.domain).toBe(ALICE_DOMAIN);
    expect(bobManifest.signature).toBeDefined();

    // 6. Verify Bob has the blobs
    const indexHash = bobManifest.content.buckets[0].index_hash.split(":")[1];
    const shard = indexHash.substring(0, 2);
    const blobPath = join(BOB_STORAGE, "pool", "sha256", shard, indexHash.substring(2, 4), indexHash.substring(4, 6), indexHash);
    expect(existsSync(blobPath)).toBe(true);

    // 7. Verify Bob's Virtual Filesystem (VFS)
    // The VFS puts files in [domain]/virtual/[bucket_id]/ (unless bucket is 'root')
    const vfsPath = join(BOB_STORAGE, "mirror", ALICE_DOMAIN, "virtual", "index.html");
    expect(existsSync(vfsPath)).toBe(true);
    const content = await readFile(vfsPath, "utf-8");
    expect(content).toBe("<h1>Alice's Home</h1>");

    const helloPath = join(BOB_STORAGE, "mirror", ALICE_DOMAIN, "virtual", "hello.txt");
    expect(existsSync(helloPath)).toBe(true);
    const helloContent = await readFile(helloPath, "utf-8");
    expect(helloContent).toBe("Hello Bob!");
  });

  it("should successfully mirror data published to the literal root using --root flag", async () => {
    // 1. Setup Alice's root content
    const ROOT_FILE = join(ALICE_SOURCE, "root_file.txt");
    await writeFile(ROOT_FILE, "I am at the root!");

    // 2. Alice publishes to literal root
    await publishAction(ALICE_SOURCE, {
      bucket: "site",
      path: "/",
      storageRoot: ALICE_STORAGE,
      domain: ALICE_DOMAIN,
      key: ALICE_PRIV,
      root: true // This is the new flag
    });

    // 3. Start Alice's node
    const context = await buildContext(join(ALICE_STORAGE, "neusnet.manifest.json"), ALICE_STORAGE);
    aliceServer = await startNode(0, context, ALICE_STORAGE);
    const alicePort = aliceServer.port;

    // 4. Bob mirrors Alice
    await mirrorAction(ALICE_DOMAIN, BOB_STORAGE, {
      peer: `http://localhost:${alicePort}`,
      key: ALICE_PUB
    });

    // 5. Verify Bob's Virtual Filesystem (VFS)
    // Files published with --root should NOT be inside a /site/ folder
    const vfsPath = join(BOB_STORAGE, "mirror", ALICE_DOMAIN, "virtual", "root_file.txt");
    expect(existsSync(vfsPath)).toBe(true);
    const content = await readFile(vfsPath, "utf-8");
    expect(content).toBe("I am at the root!");

    // Verify there is no "site" directory (ghost folder)
    const ghostPath = join(BOB_STORAGE, "mirror", ALICE_DOMAIN, "virtual", "site");
    expect(existsSync(ghostPath)).toBe(false);
  });
});
