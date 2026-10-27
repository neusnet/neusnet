import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { existsSync } from "fs";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import { join } from "path";
import { mirrorAction } from "../../src/cli/mirror/mirror";
import { publishAction } from "../../src/cli/publish/publish";
import { buildContext, startNode } from "../../src/server/daemon";

describe("NEUS_METRICS: mirror records memory per run", () => {
  const TEST_ROOT = join(import.meta.dir, "..", "test-metrics");
  const MIKU_STORAGE = join(TEST_ROOT, "miku_storage");
  const KAITO_STORAGE = join(TEST_ROOT, "kaito_storage");
  const MIKU_SOURCE = join(TEST_ROOT, "miku_source");
  const METRICS_FILE = join(TEST_ROOT, "metrics", "e4.csv");

  const MIKU_PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const MIKU_PUB = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
  const MIKU_DOMAIN = "miku.voc";

  const HEADER = "domain,status,duration_ms,peak_heap_bytes,peak_rss_bytes,blobs_synced,bytes_synced";

  let mikuServer: any;
  let miku: string;

  async function metricsLines() {
    return (await readFile(METRICS_FILE, "utf-8")).trimEnd().split("\n");
  }

  beforeEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
    await mkdir(MIKU_STORAGE, { recursive: true });
    await mkdir(KAITO_STORAGE, { recursive: true });
    await mkdir(MIKU_SOURCE, { recursive: true });
    await writeFile(join(MIKU_SOURCE, "index.html"), "<h1>Miku's Home</h1>");
    await writeFile(join(MIKU_SOURCE, "hello.txt"), "hello");

    await publishAction(MIKU_SOURCE, {
      bucket: "root",
      path: "/",
      storageRoot: MIKU_STORAGE,
      domain: MIKU_DOMAIN,
      key: MIKU_PRIV
    });
    const mikuContext = await buildContext(join(MIKU_STORAGE, "neusnet.manifest.json"), MIKU_STORAGE);
    mikuServer = await startNode(0, mikuContext, MIKU_STORAGE);
    miku = `http://localhost:${mikuServer.port}`;

    process.env.NEUS_METRICS = METRICS_FILE;
  });

  afterEach(async () => {
    delete process.env.NEUS_METRICS;
    mikuServer?.stop();
    mikuServer = undefined;
    // Give the server a moment to close
    await new Promise(r => setTimeout(r, 100));
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true });
  });

  it("should write one header and one row per run", async () => {
    await mirrorAction(MIKU_DOMAIN, KAITO_STORAGE, { peer: miku, key: MIKU_PUB });

    let lines = await metricsLines();
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(HEADER);

    const [domain, status, ...numbers] = lines[1]!.split(",");
    expect(domain).toBe(MIKU_DOMAIN);
    expect(status).toBe("ok");
    for (const n of numbers) expect(Number(n)).toBeGreaterThan(0);
    expect(Number(numbers[4])).toBe("<h1>Miku's Home</h1>".length + "hello".length);

    // Second run: nothing left to sync, still one header
    await mirrorAction(MIKU_DOMAIN, KAITO_STORAGE, { peer: miku, key: MIKU_PUB });

    lines = await metricsLines();
    expect(lines).toHaveLength(3);
    expect(lines.filter(l => l === HEADER)).toHaveLength(1);
    expect(lines[2]).toStartWith(`${MIKU_DOMAIN},ok,`);
    expect(lines[2]).toEndWith(",0,0");
  });

  it("should write a fail row before exiting", async () => {
    const errorSpy = spyOn(console, "error").mockImplementation(() => {});
    const exitSpy = spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`ProcessExited: ${code}`);
    });
    try {
      await expect(
        mirrorAction(MIKU_DOMAIN, KAITO_STORAGE, { peer: "http://localhost:1", key: MIKU_PUB })
      ).rejects.toThrow("ProcessExited: 1");
    } finally {
      exitSpy.mockRestore();
      errorSpy.mockRestore();
    }

    const lines = await metricsLines();
    expect(lines).toHaveLength(2);
    expect(lines[1]).toStartWith(`${MIKU_DOMAIN},fail,`);
    expect(lines[1]).toEndWith(",0,0");
  });

  it("should write nothing when NEUS_METRICS is unset", async () => {
    delete process.env.NEUS_METRICS;
    await mirrorAction(MIKU_DOMAIN, KAITO_STORAGE, { peer: miku, key: MIKU_PUB });

    expect(existsSync(METRICS_FILE)).toBe(false);
  });
});
