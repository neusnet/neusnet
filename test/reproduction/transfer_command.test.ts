import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import { publishAction } from "../../src/cli/publish/publish";
import { transferAction } from "../../src/cli/transfer/transfer";
import { buildContext, startNode } from "../../src/server/daemon";

describe("CLI Transfer Action", () => {
  const TEST_ROOT = "/tmp/test-transfer-action";
  const MIKU_STORAGE = join(TEST_ROOT, "miku_storage");
  const KAITO_STORAGE = join(TEST_ROOT, "kaito_storage");
  const MIKU_SOURCE = join(TEST_ROOT, "miku_source");
  const OUTPUT_DIR = join(TEST_ROOT, "output");

  const MIKU_PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const MIKU_PUB = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
  const MIKU_DOMAIN = "miku.voc";

  let mikuServer: any;

  beforeEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true, force: true });
    await mkdir(MIKU_STORAGE, { recursive: true });
    await mkdir(KAITO_STORAGE, { recursive: true });
    await mkdir(MIKU_SOURCE, { recursive: true });
    await mkdir(OUTPUT_DIR, { recursive: true });
  });

  afterEach(async () => {
    if (mikuServer) {
      mikuServer.stop();
      await new Promise(r => setTimeout(r, 100));
    }
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true, force: true });
  });

  it("should successfully transfer a file from a remote node using --peer", async () => {
    // 1. Setup Miku's content
    await writeFile(join(MIKU_SOURCE, "hello.txt"), "Hello from Miku!");

    // 2. Miku publishes her content
    await publishAction(MIKU_SOURCE, {
      bucket: "root",
      path: "/",
      storageRoot: MIKU_STORAGE,
      domain: MIKU_DOMAIN,
      key: MIKU_PRIV
    });

    // 3. Start Miku's node
    const manifestPath = join(MIKU_STORAGE, "neusnet.manifest.json");
    const context = await buildContext(manifestPath, MIKU_STORAGE);
    mikuServer = await startNode(0, context, MIKU_STORAGE);
    const mikuPort = mikuServer.port;

    // 4. Kaito transfers from Miku's peer using --peer localhost:PORT
    // We mock the process.exit since the CLI tool uses it on failure
    const originalExit = process.exit;
    let exitCode: number | undefined;
    (process.exit as any) = (code?: number) => { exitCode = code; };

    try {
        await transferAction(`neus://${MIKU_DOMAIN}/hello.txt`, KAITO_STORAGE, {
          peer: `localhost:${mikuPort}`,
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
    expect(await Bun.file(targetPath).text()).toBe("Hello from Miku!");
  });
});
