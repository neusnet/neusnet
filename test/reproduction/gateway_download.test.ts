import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import { publishAction } from "../../src/cli/publish/publish";
import { buildContext } from "../../src/server/daemon";
import { handleGatewayRequest } from "../../src/server/gateway";

describe("Gateway Folder Download", () => {
  const TEST_ROOT = "/tmp/test-gateway-download";
  const STORAGE = join(TEST_ROOT, "storage");
  const SOURCE = join(TEST_ROOT, "source");
  const PRIV = "fcd1b7a992012bc9ba0c444bb68f7114e46f15c1ac045864943a8f2564b9523d";
  const DOMAIN = "test.neus";

  beforeEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true, force: true });
    await mkdir(STORAGE, { recursive: true });
    await mkdir(join(SOURCE, "folder"), { recursive: true });
    await writeFile(join(SOURCE, "folder", "file.txt"), "Hello world");
  });

  afterEach(async () => {
    if (existsSync(TEST_ROOT)) await rm(TEST_ROOT, { recursive: true, force: true });
  });

  it("should successfully generate a TAR stream for a folder download", async () => {
    // 1. Publish content (creates binary FlatBuffers indices)
    await publishAction(SOURCE, {
      bucket: "root",
      path: "/",
      storageRoot: STORAGE,
      domain: DOMAIN,
      key: PRIV
    });

    // 2. Build server context
    const manifestPath = join(STORAGE, "neusnet.manifest.json");
    const context = await buildContext(manifestPath, STORAGE);

    // 3. Mock a gateway request for the folder download
    const request = new Request(`http://localhost/neus/folder/?download=1`);

    // 4. Handle request
    const response = await handleGatewayRequest(request, context, STORAGE);

    // 5. Assertions
    expect(response).not.toBeNull();
    expect(response!.status).toBe(200);
    expect(response!.headers.get("Content-Type")).toBe("application/x-tar");

    // The stream should not throw SyntaxError when being consumed
    if (response!.body) {
        const reader = response!.body.getReader();
        let totalBytes = 0;
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            totalBytes += value.length;
        }
        // TAR should have at least Header (512) + File (512 padded) + Footer (1024)
        expect(totalBytes).toBeGreaterThan(1024);
    }
  });
});
