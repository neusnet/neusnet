import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { existsSync } from "fs";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import { join } from "path";
import { mirrorAction } from "../../src/cli/mirror/mirror";
import { publishAction } from "../../src/cli/publish/publish";
import { buildContext, startNode } from "../../src/server/daemon";

describe("Rollback Check: mirror refuses an older manifest", () => {
  const TEST_ROOT = join(import.meta.dir, "..", "test-rollback");
  const MIKU_STORAGE = join(TEST_ROOT, "miku_storage");
  const KAITO_STORAGE = join(TEST_ROOT, "kaito_storage");
  const LUKA_STORAGE = join(TEST_ROOT, "luka_storage");
  const MIKU_SOURCE = join(TEST_ROOT, "miku_source");

  const MIKU_PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const MIKU_PUB = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
  const MIKU_DOMAIN = "miku.voc";

  const LUKA_MANIFEST = join(LUKA_STORAGE, "mirror", MIKU_DOMAIN, "neusnet.manifest.json");

  let mikuServer: any;
  let kaitoServer: any;
  let miku: string;
  let kaito: string;

  async function publishMiku(text: string) {
    await writeFile(join(MIKU_SOURCE, "hello.txt"), text);
    await publishAction(MIKU_SOURCE, {
      bucket: "root",
      path: "/",
      storageRoot: MIKU_STORAGE,
      domain: MIKU_DOMAIN,
      key: MIKU_PRIV
    });
  }

  async function savedUpdated(storage: string) {
    const manifest = JSON.parse(await readFile(join(storage, "mirror", MIKU_DOMAIN, "neusnet.manifest.json"), "utf-8"));
    return manifest.content.metadata.updated as string;
  }

  async function lukaHello() {
    return readFile(join(LUKA_STORAGE, "mirror", MIKU_DOMAIN, "virtual", "hello.txt"), "utf-8");
  }

  // Miku publishes v1; Kaito and Luka mirror it. Miku publishes v2; Luka mirrors it.
  // Kaito is left serving v1: a stale (or malicious) mirror with a validly signed manifest.
  async function setup() {
    await publishMiku("v1");
    const mikuContext = await buildContext(join(MIKU_STORAGE, "neusnet.manifest.json"), MIKU_STORAGE);
    mikuServer = await startNode(0, mikuContext, MIKU_STORAGE);
    miku = `http://localhost:${mikuServer.port}`;

    await mirrorAction(MIKU_DOMAIN, KAITO_STORAGE, { peer: miku, key: MIKU_PUB });
    await mirrorAction(MIKU_DOMAIN, LUKA_STORAGE, { peer: miku, key: MIKU_PUB });
    const v1 = await savedUpdated(LUKA_STORAGE);

    // `updated` has millisecond resolution; make sure v2 lands on a later one.
    await new Promise(r => setTimeout(r, 10));
    await publishMiku("v2");
    await mirrorAction(MIKU_DOMAIN, LUKA_STORAGE, { peer: miku, key: MIKU_PUB });
    const v2 = await savedUpdated(LUKA_STORAGE);

    const kaitoContext = await buildContext(join(KAITO_STORAGE, "neusnet.manifest.json"), KAITO_STORAGE);
    kaitoServer = await startNode(0, kaitoContext, KAITO_STORAGE);
    kaito = `http://localhost:${kaitoServer.port}`;

    return { v1, v2 };
  }

  beforeEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
    await mkdir(MIKU_STORAGE, { recursive: true });
    await mkdir(KAITO_STORAGE, { recursive: true });
    await mkdir(LUKA_STORAGE, { recursive: true });
    await mkdir(MIKU_SOURCE, { recursive: true });
    await writeFile(join(MIKU_SOURCE, "index.html"), "<h1>Miku's Home</h1>");
  });

  afterEach(async () => {
    for (const server of [mikuServer, kaitoServer]) server?.stop();
    mikuServer = kaitoServer = undefined;
    // Give the servers a moment to close
    await new Promise(r => setTimeout(r, 100));
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
  });

  it("should accept a newer manifest", async () => {
    const { v1, v2 } = await setup();

    expect(Date.parse(v2)).toBeGreaterThan(Date.parse(v1));
    expect(await lukaHello()).toBe("v2");
  });

  it("should reject an older manifest and leave the saved copy untouched", async () => {
    const { v1, v2 } = await setup();
    const before = await readFile(LUKA_MANIFEST, "utf-8");

    const errorSpy = spyOn(console, "error").mockImplementation(() => {});
    const exitSpy = spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`ProcessExited: ${code}`);
    });
    try {
      await expect(
        mirrorAction(MIKU_DOMAIN, LUKA_STORAGE, { peer: kaito, key: MIKU_PUB })
      ).rejects.toThrow("ProcessExited: 1");
      const output = errorSpy.mock.calls.flat().join(" ");
      expect(output).toContain("Rollback detected");
      expect(output).toContain(v1);
      expect(output).toContain(v2);
    } finally {
      exitSpy.mockRestore();
      errorSpy.mockRestore();
    }

    expect(await readFile(LUKA_MANIFEST, "utf-8")).toBe(before);
    expect(await lukaHello()).toBe("v2");
  });

  it("should accept an older manifest with --allow-rollback", async () => {
    const { v1 } = await setup();

    await mirrorAction(MIKU_DOMAIN, LUKA_STORAGE, { peer: kaito, key: MIKU_PUB, allowRollback: true });

    expect(await savedUpdated(LUKA_STORAGE)).toBe(v1);
    expect(await lukaHello()).toBe("v1");
  });

  it("should accept an equal manifest without changing it", async () => {
    await setup();
    const before = await readFile(LUKA_MANIFEST, "utf-8");

    const logSpy = spyOn(console, "log");
    try {
      await mirrorAction(MIKU_DOMAIN, LUKA_STORAGE, { peer: miku, key: MIKU_PUB });
      expect(logSpy.mock.calls.flat().join(" ")).toContain("already up to date");
    } finally {
      logSpy.mockRestore();
    }

    expect(await readFile(LUKA_MANIFEST, "utf-8")).toBe(before);
    expect(await lukaHello()).toBe("v2");
  });
});
