import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test";
import { existsSync, readdirSync } from "fs";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
import { join } from "path";
import { mirrorAction } from "../../src/cli/mirror/mirror";
import { publishAction } from "../../src/cli/publish/publish";
import { buildContext, startNode } from "../../src/server/daemon";

describe("Manifest Relay: Miku -> Kaito -> Luka", () => {
  const TEST_ROOT = "/tmp/test-manifest-relay";
  const MIKU_STORAGE = join(TEST_ROOT, "miku_storage");
  const KAITO_STORAGE = join(TEST_ROOT, "kaito_storage");
  const LUKA_STORAGE = join(TEST_ROOT, "luka_storage");
  const MIKU_SOURCE = join(TEST_ROOT, "miku_source");

  const MIKU_PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const MIKU_PUB = "8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad";
  const MIKU_DOMAIN = "miku.voc";

  let mikuServer: any;
  let kaitoServer: any;

  // Miku publishes and serves; Kaito mirrors Miku and serves the copy.
  async function setupRelay() {
    await writeFile(join(MIKU_SOURCE, "index.html"), "<h1>Miku's Home</h1>");
    await writeFile(join(MIKU_SOURCE, "hello.txt"), "Hello Luka!");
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

    const kaitoContext = await buildContext(join(KAITO_STORAGE, "neusnet.manifest.json"), KAITO_STORAGE);
    kaitoServer = await startNode(0, kaitoContext, KAITO_STORAGE);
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

  it("should mirror miku.voc through kaito while the origin is offline", async () => {
    await setupRelay();
    mikuServer.stop();
    mikuServer = undefined;

    await mirrorAction(MIKU_DOMAIN, LUKA_STORAGE, { peer: `http://localhost:${kaitoServer.port}`, key: MIKU_PUB });

    const lukaManifest = JSON.parse(await readFile(join(LUKA_STORAGE, "mirror", MIKU_DOMAIN, "neusnet.manifest.json"), "utf-8"));
    expect(lukaManifest.domain).toBe(MIKU_DOMAIN);

    const virtual = join(LUKA_STORAGE, "mirror", MIKU_DOMAIN, "virtual");
    expect(await readFile(join(virtual, "index.html"), "utf-8")).toBe("<h1>Miku's Home</h1>");
    expect(await readFile(join(virtual, "hello.txt"), "utf-8")).toBe("Hello Luka!");
  });

  it("should answer 404 for a domain the node does not carry", async () => {
    await setupRelay();
    const res = await fetch(`http://localhost:${kaitoServer.port}/.well-known/neusnet/domains/nobody.test/manifest.json`);
    expect(res.status).toBe(404);
  });

  it("should answer 404 for anything but the canonical domain form", async () => {
    await setupRelay();
    const relay = (segment: string) =>
      fetch(`http://localhost:${kaitoServer.port}/.well-known/neusnet/domains/${segment}/manifest.json`);

    expect((await relay(MIKU_DOMAIN)).status).toBe(200);
    for (const segment of ["..%2F..%2Fetc", "MIKU.voc", `${MIKU_DOMAIN}.`, "miku_voc", "m%C3%ADku.voc"]) {
      expect((await relay(segment)).status).toBe(404);
    }
  });

  it("should serve the origin's own domain through the same route as any mirrored one", async () => {
    await setupRelay();
    const res = await fetch(`http://localhost:${mikuServer.port}/.well-known/neusnet/domains/${MIKU_DOMAIN}/manifest.json`);
    expect(res.status).toBe(200);
    expect((await res.json() as any).domain).toBe(MIKU_DOMAIN);

    // The shorthand own-manifest route is gone
    const old = await fetch(`http://localhost:${mikuServer.port}/.well-known/neusnet/manifest.json`);
    expect(old.status).toBe(404);
  });

  // DNS is identity and verification, never a gate: a node with no domain still publishes and serves
  async function serveLocal(domain: string | undefined, check: (base: string) => Promise<void>) {
    const previous = process.env.NEUS_DOMAIN;
    delete process.env.NEUS_DOMAIN;
    let localServer: any;
    try {
      await writeFile(join(MIKU_SOURCE, "hello.txt"), "Hello from a local node");
      await publishAction(MIKU_SOURCE, { bucket: "root", path: "/", storageRoot: LUKA_STORAGE, domain, key: MIKU_PRIV });
      const context = await buildContext(join(LUKA_STORAGE, "neusnet.manifest.json"), LUKA_STORAGE);
      localServer = await startNode(0, context, LUKA_STORAGE);
      await check(`http://localhost:${localServer.port}/.well-known/neusnet`);
    } finally {
      localServer?.stop();
      if (previous !== undefined) process.env.NEUS_DOMAIN = previous;
    }
  }

  it("should publish and serve under localhost when no domain is set", async () => {
    await serveLocal(undefined, async base => {
      const res = await fetch(`${base}/domains/localhost/manifest.json`);
      expect(res.status).toBe(200);
      expect((await res.json() as any).domain).toBe("localhost");
      expect((await (await fetch(`${base}/node.json`)).json() as any).domain).toBe("localhost");
    });
  });

  it("should serve a dummy single-label name in its canonical form", async () => {
    await serveLocal("MyCoolNeusnetNode", async base => {
      const res = await fetch(`${base}/domains/mycoolneusnetnode/manifest.json`);
      expect(res.status).toBe(200);
      expect((await res.json() as any).domain).toBe("mycoolneusnetnode");
    });
  });

  it("should mirror a domain-less node only when the peer opts out of verification", async () => {
    await serveLocal(undefined, async base => {
      const peer = base.replace("/.well-known/neusnet", "");
      await mirrorAction("localhost", KAITO_STORAGE, { peer, skipVerify: true });
      expect(existsSync(join(KAITO_STORAGE, "mirror", "localhost", "neusnet.manifest.json"))).toBe(true);
    });
  });

  it("should reject a relayed manifest that was tampered with", async () => {
    await setupRelay();
    const relayedPath = join(KAITO_STORAGE, "mirror", MIKU_DOMAIN, "neusnet.manifest.json");
    const relayed = JSON.parse(await readFile(relayedPath, "utf-8"));
    const title: string = relayed.content.metadata.title;
    relayed.content.metadata.title = (title[0] === "X" ? "Y" : "X") + title.slice(1);
    await writeFile(relayedPath, JSON.stringify(relayed, null, 2));

    const errorSpy = spyOn(console, "error").mockImplementation(() => {});
    const exitSpy = spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`ProcessExited: ${code}`);
    });
    try {
      await expect(
        mirrorAction(MIKU_DOMAIN, LUKA_STORAGE, { peer: `http://localhost:${kaitoServer.port}`, key: MIKU_PUB })
      ).rejects.toThrow("ProcessExited: 1");
      expect(errorSpy.mock.calls.flat().join(" ")).toContain("Signature mismatch");
    } finally {
      exitSpy.mockRestore();
      errorSpy.mockRestore();
    }

    const lukaPool = join(LUKA_STORAGE, "pool");
    expect(existsSync(lukaPool) ? readdirSync(lukaPool, { recursive: true }).length : 0).toBe(0);
    expect(existsSync(join(LUKA_STORAGE, "mirror", MIKU_DOMAIN))).toBe(false);
  });
});
