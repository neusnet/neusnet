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
      await new Promise(r => setTimeout(r, 100));
    }
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
  });

  it("should successfully unmirror a domain and clean up state", async () => {
    // 1. Setup Miku's content & publish
    await writeFile(join(MIKU_SOURCE, "hello.txt"), "Hello Kaito!");
    await publishAction(MIKU_SOURCE, {
      bucket: "root",
      path: "/",
      storageRoot: MIKU_STORAGE,
      domain: MIKU_DOMAIN,
      key: MIKU_PRIV
    });

    // 2. Start Miku's node
    const context = await buildContext(join(MIKU_STORAGE, "neusnet.manifest.json"), MIKU_STORAGE);
    mikuServer = await startNode(0, context, MIKU_STORAGE);
    const mikuPort = mikuServer.port;

    // 3. Kaito mirrors Miku
    await mirrorAction(MIKU_DOMAIN, KAITO_STORAGE, {
      peer: `http://localhost:${mikuPort}`,
      key: MIKU_PUB
    });

    // 4. Verify initial state (Mirrored)
    const mirroredManifestPath = join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "neusnet.manifest.json");
    const vfsPath = join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "virtual", "hello.txt");
    expect(existsSync(mirroredManifestPath)).toBe(true);
    expect(existsSync(vfsPath)).toBe(true);

    const ledger = await loadSubscriptions(KAITO_STORAGE);
    expect(ledger.subscriptions[MIKU_DOMAIN]).toBeDefined();

    // 5. Kaito unmirrors Miku
    await unmirrorAction(MIKU_DOMAIN, KAITO_STORAGE);

    // 6. Verify final state (Cleanup)
    expect(existsSync(mirroredManifestPath)).toBe(false);
    expect(existsSync(vfsPath)).toBe(false);
    expect(existsSync(join(KAITO_STORAGE, "mirror", MIKU_DOMAIN))).toBe(false);

    const updatedLedger = await loadSubscriptions(KAITO_STORAGE);
    expect(updatedLedger.subscriptions[MIKU_DOMAIN]).toBeUndefined();

    // 7. Verify blobs remain in pool (for GC to handle)
    const manifest = JSON.parse(await readFile(join(MIKU_STORAGE, "neusnet.manifest.json"), "utf-8"));
    const indexHash = manifest.content.buckets[0].index_hash.split(":")[1];
    const shard = indexHash.substring(0, 2);
    const blobPath = join(KAITO_STORAGE, "pool", "sha256", shard, indexHash.substring(2, 4), indexHash.substring(4, 6), indexHash);
    expect(existsSync(blobPath)).toBe(true);
  });
});
