import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import { join } from "path";
import { mirrorAction } from "../../src/cli/mirror/mirror";
import { unmirrorAction } from "../../src/cli/mirror/unmirror";
import { publishAction } from "../../src/cli/publish/publish";
import { loadSubscriptions } from "../../src/core/subscription";
import { buildContext, startNode } from "../../src/server/daemon";

describe("Unmirror Feature", () => {
  const TEST_ROOT = "/tmp/test-unmirror-feature";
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

  it("should successfully unmirror a domain and clean up state", async () => {
    // 1. Setup Alice's content & publish
    await writeFile(join(ALICE_SOURCE, "hello.txt"), "Hello Bob!");
    await publishAction(ALICE_SOURCE, {
      bucket: "root",
      path: "/",
      storageRoot: ALICE_STORAGE,
      domain: ALICE_DOMAIN,
      key: ALICE_PRIV
    });

    // 2. Start Alice's node
    const context = await buildContext(join(ALICE_STORAGE, "neusnet.manifest.json"), ALICE_STORAGE);
    aliceServer = await startNode(0, context, ALICE_STORAGE);
    const alicePort = aliceServer.port;

    // 3. Bob mirrors Alice
    await mirrorAction(ALICE_DOMAIN, BOB_STORAGE, {
      peer: `http://localhost:${alicePort}`,
      key: ALICE_PUB
    });

    // 4. Verify initial state (Mirrored)
    const mirroredManifestPath = join(BOB_STORAGE, "mirror", ALICE_DOMAIN, "neusnet.manifest.json");
    const vfsPath = join(BOB_STORAGE, "mirror", ALICE_DOMAIN, "virtual", "hello.txt");
    expect(existsSync(mirroredManifestPath)).toBe(true);
    expect(existsSync(vfsPath)).toBe(true);

    const ledger = await loadSubscriptions(BOB_STORAGE);
    expect(ledger.subscriptions[ALICE_DOMAIN]).toBeDefined();

    // 5. Bob unmirrors Alice
    await unmirrorAction(ALICE_DOMAIN, BOB_STORAGE);

    // 6. Verify final state (Cleanup)
    expect(existsSync(mirroredManifestPath)).toBe(false);
    expect(existsSync(vfsPath)).toBe(false);
    expect(existsSync(join(BOB_STORAGE, "mirror", ALICE_DOMAIN))).toBe(false);

    const updatedLedger = await loadSubscriptions(BOB_STORAGE);
    expect(updatedLedger.subscriptions[ALICE_DOMAIN]).toBeUndefined();

    // 7. Verify blobs remain in pool (for GC to handle)
    const manifest = JSON.parse(await readFile(join(ALICE_STORAGE, "neusnet.manifest.json"), "utf-8"));
    const indexHash = manifest.content.buckets[0].index_hash.split(":")[1];
    const shard = indexHash.substring(0, 2);
    const blobPath = join(BOB_STORAGE, "pool", "sha256", shard, indexHash.substring(2, 4), indexHash.substring(4, 6), indexHash);
    expect(existsSync(blobPath)).toBe(true);
  });
});
