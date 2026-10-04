import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { existsSync } from "fs";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";

async function resolvePrivateKey(options: {
  key?: string,
  storageRoot: string
}, env: Record<string, string | undefined>): Promise<string | undefined> {
  // Priority: 1. Explicit --key flag
  if (options.key) return options.key;

  // 2. identity.key in storage
  const localKeyPath = join(options.storageRoot, "identity.key");
  if (existsSync(localKeyPath)) {
    return (await Bun.file(localKeyPath).text()).trim();
  }

  // 3. (REMOVED) Env var
  return undefined;
}

describe("Identity Resolution Priorities", () => {
  const TEST_STORAGE = join(import.meta.dir, "..", "test-identity-resolution");
  const KEY_IN_FILE = "1111111111111111111111111111111111111111111111111111111111111111";
  const KEY_IN_ENV = "2222222222222222222222222222222222222222222222222222222222222222";
  const KEY_IN_FLAG = "3333333333333333333333333333333333333333333333333333333333333333";

  beforeEach(async () => {
    if (existsSync(TEST_STORAGE)) await rm(TEST_STORAGE, { recursive: true });
    await mkdir(TEST_STORAGE, { recursive: true });
  });

  afterEach(async () => {
    if (existsSync(TEST_STORAGE)) await rm(TEST_STORAGE, { recursive: true });
  });

  it("should prioritize the --key flag above everything else", async () => {
    await writeFile(join(TEST_STORAGE, "identity.key"), KEY_IN_FILE);
    const env = { NEUS_KEY: KEY_IN_ENV };
    const options = { key: KEY_IN_FLAG, storageRoot: TEST_STORAGE };

    const resolved = await resolvePrivateKey(options, env);
    expect(resolved).toBe(KEY_IN_FLAG);
  });

  it("should prioritize the identity.key file over other local states", async () => {
    await writeFile(join(TEST_STORAGE, "identity.key"), KEY_IN_FILE);
    const env = { NEUS_KEY: KEY_IN_ENV };
    const options = { storageRoot: TEST_STORAGE };

    const resolved = await resolvePrivateKey(options, env);
    expect(resolved).toBe(KEY_IN_FILE);
  });

  it("should NOT fallback to the environment variable if no file exists", async () => {
    const env = { NEUS_KEY: KEY_IN_ENV };
    const options = { storageRoot: TEST_STORAGE };

    const resolved = await resolvePrivateKey(options, env);
    expect(resolved).toBeUndefined();
  });
});
