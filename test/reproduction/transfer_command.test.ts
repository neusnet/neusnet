import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import { publishAction } from "../../src/cli/publish/publish";
import { transferAction } from "../../src/cli/transfer/transfer";
import { buildContext, startNode } from "../../src/server/daemon";

describe("CLI Transfer Action", () => {
  const TEST_ROOT = "/tmp/test-transfer-action";
  const ALICE_STORAGE = join(TEST_ROOT, "alice_storage");
  const BOB_STORAGE = join(TEST_ROOT, "bob_storage");
  const ALICE_SOURCE = join(TEST_ROOT, "alice_source");
  const OUTPUT_DIR = join(TEST_ROOT, "output");

  const ALICE_PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const ALICE_PUB = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
  const ALICE_DOMAIN = "alice.neus";

  let aliceServer: any;

  beforeEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true, force: true });
    await mkdir(ALICE_STORAGE, { recursive: true });
    await mkdir(BOB_STORAGE, { recursive: true });
    await mkdir(ALICE_SOURCE, { recursive: true });
    await mkdir(OUTPUT_DIR, { recursive: true });
  });

  afterEach(async () => {
    if (aliceServer) {
      aliceServer.stop();
      await new Promise(r => setTimeout(r, 100));
    }
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true, force: true });
  });

  it("should successfully transfer a file from a remote node using --peer", async () => {
    // 1. Setup Alice's content
    await writeFile(join(ALICE_SOURCE, "hello.txt"), "Hello from Alice!");

    // 2. Alice publishes her content
    await publishAction(ALICE_SOURCE, {
      bucket: "root",
      path: "/",
      storageRoot: ALICE_STORAGE,
      domain: ALICE_DOMAIN,
      key: ALICE_PRIV
    });

    // 3. Start Alice's node
    const manifestPath = join(ALICE_STORAGE, "neusnet.manifest.json");
    const context = await buildContext(manifestPath, ALICE_STORAGE);
    aliceServer = await startNode(0, context, ALICE_STORAGE);
    const alicePort = aliceServer.port;

    // 4. Bob transfers from Alice's peer using --peer localhost:PORT
    // We mock the process.exit since the CLI tool uses it on failure
    const originalExit = process.exit;
    let exitCode: number | undefined;
    (process.exit as any) = (code?: number) => { exitCode = code; };

    try {
        await transferAction(`neus://${ALICE_DOMAIN}/hello.txt`, BOB_STORAGE, {
          peer: `localhost:${alicePort}`,
          output: OUTPUT_DIR,
          skipVerify: true
        });
    } finally {
        process.exit = originalExit;
    }

    if (exitCode !== undefined) {
        throw new Error(`Transfer failed with exit code ${exitCode}`);
    }

    // 5. Verify the file arrived
    const targetPath = join(OUTPUT_DIR, "hello.txt");
    expect(existsSync(targetPath)).toBe(true);
    expect(await Bun.file(targetPath).text()).toBe("Hello from Alice!");
  });
});
