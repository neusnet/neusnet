import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { randomBytes } from "crypto";
import { existsSync } from "fs";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import { join } from "path";
import { mirrorAction } from "../../src/cli/mirror/mirror";
import { publishAction } from "../../src/cli/publish/publish";
import { getPoolPath } from "../../src/core/storage";
import { buildContext, startNode } from "../../src/server/daemon";

describe("Peer Fallback: --peer tried in order", () => {
  const TEST_ROOT = join(import.meta.dir, "..", "test-peer-fallback");
  const MIKU_STORAGE = join(TEST_ROOT, "miku_storage");
  const KAITO_STORAGE = join(TEST_ROOT, "kaito_storage");
  const LUKA_STORAGE = join(TEST_ROOT, "luka_storage");
  const MIKU_SOURCE = join(TEST_ROOT, "miku_source");

  const MIKU_PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const MIKU_PUB = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
  const MIKU_DOMAIN = "miku.voc";
  const HELLO = "Hello Luka!";

  // Port 1 refuses connections.
  const OFFLINE_A = "http://localhost:1";
  const OFFLINE_B = "http://localhost:2";

  let mikuServer: any;
  let kaitoServer: any;

  async function startMiku() {
    await writeFile(join(MIKU_SOURCE, "index.html"), "<h1>Miku's Home</h1>");
    await writeFile(join(MIKU_SOURCE, "hello.txt"), HELLO);
    await publishAction(MIKU_SOURCE, {
      bucket: "root",
      path: "/",
      storageRoot: MIKU_STORAGE,
      domain: MIKU_DOMAIN,
      key: MIKU_PRIV
    });

    const mikuContext = await buildContext(join(MIKU_STORAGE, "neusnet.manifest.json"), MIKU_STORAGE);
    mikuServer = await startNode(0, mikuContext, MIKU_STORAGE);
    return `http://localhost:${mikuServer.port}`;
  }

  async function expectLukaHasMiku() {
    const virtual = join(LUKA_STORAGE, "mirror", MIKU_DOMAIN, "virtual");
    expect(await readFile(join(virtual, "index.html"), "utf-8")).toBe("<h1>Miku's Home</h1>");
    expect(await readFile(join(virtual, "hello.txt"), "utf-8")).toBe(HELLO);
  }

  beforeEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
    await mkdir(MIKU_STORAGE, { recursive: true });
    await mkdir(KAITO_STORAGE, { recursive: true });
    await mkdir(LUKA_STORAGE, { recursive: true });
    await mkdir(MIKU_SOURCE, { recursive: true });
  });

  afterEach(async () => {
    for (const server of [mikuServer, kaitoServer]) server?.stop();
    mikuServer = kaitoServer = undefined;
    // Give the servers a moment to close
    await new Promise(r => setTimeout(r, 100));
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
  });

  it("should skip an offline first peer without paying its retry backoff", async () => {
    const miku = await startMiku();

    const start = Date.now();
    await mirrorAction(MIKU_DOMAIN, LUKA_STORAGE, { peer: [OFFLINE_A, miku], key: MIKU_PUB });
    const elapsed = Date.now() - start;

    await expectLukaHasMiku();
    // One full retry run on the dead peer alone would take ~6 s.
    expect(elapsed).toBeLessThan(3000);
  });

  it("should fall back to the next peer when the first serves a corrupt blob", async () => {
    const miku = await startMiku();
    await mirrorAction(MIKU_DOMAIN, KAITO_STORAGE, { peer: miku, key: MIKU_PUB });

    const helloHash = new Bun.CryptoHasher("sha256").update(HELLO).digest("hex");
    const kaitoBlob = getPoolPath(helloHash, KAITO_STORAGE);
    expect(existsSync(kaitoBlob)).toBe(true);
    await writeFile(kaitoBlob, randomBytes(64));

    const kaitoContext = await buildContext(join(KAITO_STORAGE, "neusnet.manifest.json"), KAITO_STORAGE);
    kaitoServer = await startNode(0, kaitoContext, KAITO_STORAGE);

    await mirrorAction(MIKU_DOMAIN, LUKA_STORAGE, { peer: [`http://localhost:${kaitoServer.port}`, miku], key: MIKU_PUB });

    await expectLukaHasMiku();
    const lukaBlob = await readFile(getPoolPath(helloHash, LUKA_STORAGE), "utf-8");
    expect(lukaBlob).toBe(HELLO);
  });

  it("should list every peer's error when all of them fail", async () => {
    const errorSpy = spyOn(console, "error").mockImplementation(() => {});
    const exitSpy = spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`ProcessExited: ${code}`);
    });
    try {
      await expect(
        mirrorAction(MIKU_DOMAIN, LUKA_STORAGE, { peer: [OFFLINE_A, OFFLINE_B], key: MIKU_PUB })
      ).rejects.toThrow("ProcessExited: 1");
      const output = errorSpy.mock.calls.flat().join(" ");
      expect(output).toContain(OFFLINE_A);
      expect(output).toContain(OFFLINE_B);
    } finally {
      exitSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});
