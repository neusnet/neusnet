import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { existsSync } from "fs";
import { mkdir, readFile, rm, stat, unlink, writeFile } from "fs/promises";
import { join } from "path";
import { mirrorAction } from "../../src/cli/mirror/mirror";
import { publishAction } from "../../src/cli/publish/publish";
import { verifyAction } from "../../src/cli/verify/verify";
import { getPoolPath, loadBucketIndex } from "../../src/core/storage";
import { buildContext, startNode } from "../../src/server/daemon";

describe("neus verify: offline integrity check", () => {
  const TEST_ROOT = join(import.meta.dir, "..", "test-verify");
  const MIKU_STORAGE = join(TEST_ROOT, "miku_storage");
  const KAITO_STORAGE = join(TEST_ROOT, "kaito_storage");
  const MIKU_SOURCE = join(TEST_ROOT, "miku_source");

  const MIKU_PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const MIKU_PUB = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
  const MIKU_DOMAIN = "miku.voc";

  const KAITO_MANIFEST = join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "neusnet.manifest.json");

  let mikuServer: any;

  // Hash of a file blob in Kaito's pool, found through the mirrored index
  async function blobHash(name: string, dir?: string) {
    const manifest = JSON.parse(await readFile(KAITO_MANIFEST, "utf-8"));
    let index = await loadBucketIndex(manifest.content.buckets[0].index_hash, KAITO_STORAGE);
    if (dir) {
      index = await loadBucketIndex(index.entries.find(e => e.name === dir)!.hash, KAITO_STORAGE);
    }
    return index.entries.find(e => e.name === name)!.hash;
  }

  // Runs verify with no node up; any fetch fails the test. Returns the exit code and all output.
  async function runVerify(options: { key?: string } = {}) {
    const fetchSpy = spyOn(globalThis, "fetch");
    const logSpy = spyOn(console, "log").mockImplementation(() => {});
    const errorSpy = spyOn(console, "error").mockImplementation(() => {});
    const exitSpy = spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`ProcessExited: ${code}`);
    });
    let code = 0;
    try {
      await verifyAction(MIKU_DOMAIN, KAITO_STORAGE, options);
    } catch (err) {
      const match = (err as Error).message.match(/^ProcessExited: (\d+)/);
      if (!match) throw err;
      code = Number(match[1]);
    } finally {
      exitSpy.mockRestore();
    }
    const output = [...logSpy.mock.calls, ...errorSpy.mock.calls].flat().join("\n");
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const spy of [fetchSpy, logSpy, errorSpy]) spy.mockRestore();
    return { code, output };
  }

  beforeEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
    await mkdir(MIKU_STORAGE, { recursive: true });
    await mkdir(KAITO_STORAGE, { recursive: true });
    await mkdir(join(MIKU_SOURCE, "docs"), { recursive: true });
    await writeFile(join(MIKU_SOURCE, "index.html"), "<h1>Miku's Home</h1>");
    await writeFile(join(MIKU_SOURCE, "docs", "song.txt"), "World is Mine");

    await publishAction(MIKU_SOURCE, {
      bucket: "root",
      path: "/",
      storageRoot: MIKU_STORAGE,
      domain: MIKU_DOMAIN,
      key: MIKU_PRIV
    });
    const mikuContext = await buildContext(join(MIKU_STORAGE, "neusnet.manifest.json"), MIKU_STORAGE);
    mikuServer = await startNode(0, mikuContext, MIKU_STORAGE);

    await mirrorAction(MIKU_DOMAIN, KAITO_STORAGE, { peer: `http://localhost:${mikuServer.port}`, key: MIKU_PUB });

    // No network from here on: verify must work with every node down
    mikuServer.stop();
    mikuServer = undefined;
  });

  afterEach(async () => {
    mikuServer?.stop();
    mikuServer = undefined;
    await new Promise(r => setTimeout(r, 100));
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
  });

  it("should pass an intact mirror", async () => {
    const { code, output } = await runVerify();

    expect(code).toBe(0);
    expect(output).toContain("all intact");
    expect(output).toContain("Signature not re-checked");
    expect(output).toContain("Missing: 0");
    expect(output).toContain("Corrupt: 0");
  });

  it("should name a blob overwritten with same-size random bytes", async () => {
    const hash = await blobHash("song.txt", "docs");
    const poolPath = getPoolPath(hash, KAITO_STORAGE);
    const { size } = await stat(poolPath);
    await writeFile(poolPath, crypto.getRandomValues(new Uint8Array(size)));

    const { code, output } = await runVerify();

    expect(code).toBe(1);
    expect(output).toContain("Corrupt: 1");
    expect(output).toContain(`corrupt ${hash.replace("sha256:", "")} docs/song.txt`);
  });

  it("should report a deleted blob as missing", async () => {
    const hash = await blobHash("index.html");
    await unlink(getPoolPath(hash, KAITO_STORAGE));

    const { code, output } = await runVerify();

    expect(code).toBe(1);
    expect(output).toContain("Missing: 1");
    expect(output).toContain(`missing ${hash.replace("sha256:", "")} index.html`);
  });

  it("should skip the contents of a missing directory index", async () => {
    const docsHash = await blobHash("docs");
    await unlink(getPoolPath(docsHash, KAITO_STORAGE));

    const { code, output } = await runVerify();

    expect(code).toBe(1);
    expect(output).toContain("contents not checked");
    expect(output).not.toContain("song.txt");
  });

  it("should reject a tampered manifest with --key", async () => {
    const manifest = JSON.parse(await readFile(KAITO_MANIFEST, "utf-8"));
    manifest.content.metadata.title = "Not Miku";
    await writeFile(KAITO_MANIFEST, JSON.stringify(manifest, null, 2));

    const { code, output } = await runVerify({ key: MIKU_PUB });

    expect(code).toBe(1);
    expect(output).toContain("Signature mismatch");
  });

  it("should accept the untouched manifest with --key", async () => {
    const { code, output } = await runVerify({ key: MIKU_PUB });

    expect(code).toBe(0);
    expect(output).toContain("Signature valid");
  });
});
