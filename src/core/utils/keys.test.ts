import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import { resolvePrivateKey } from "./keys";
import type { KeyOptions } from "../../types";

describe("resolvePrivateKey", () => {
  const testDir = join(import.meta.dir, "../../../test/utils-keys-tmp");
  const validHex = "a".repeat(64);

  beforeAll(async () => {
    await mkdir(testDir, { recursive: true });
  });

  afterAll(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  // --- happy path: explicit --key flag ---

  test("resolves a valid hex key passed via the key option", async () => {
    const opts: KeyOptions = { key: validHex, storageRoot: testDir };
    const result = await resolvePrivateKey(opts);
    expect(result).toBeInstanceOf(Uint8Array);
    expect(result.length).toBe(32); // 64 hex chars = 32 bytes
  });

  // --- happy path: identity.key file in storageRoot ---

  test("reads identity.key from storageRoot when no explicit key is given", async () => {
    const storageRoot = join(testDir, "with-identity-key");
    await mkdir(storageRoot, { recursive: true });
    await writeFile(join(storageRoot, "identity.key"), validHex);

    const opts: KeyOptions = { storageRoot };
    const result = await resolvePrivateKey(opts);
    expect(result).toBeInstanceOf(Uint8Array);
    expect(result.length).toBe(32);
  });

  test("strips leading/trailing whitespace from identity.key file", async () => {
    const storageRoot = join(testDir, "whitespace-key");
    await mkdir(storageRoot, { recursive: true });
    await writeFile(join(storageRoot, "identity.key"), `  ${validHex}  \n`);

    const opts: KeyOptions = { storageRoot };
    const result = await resolvePrivateKey(opts);
    expect(result.length).toBe(32);
  });

  // --- happy path: key is a path to a file ---

  test("resolves a key when the key option is a path to a file containing the hex key", async () => {
    const keyFilePath = join(testDir, "my.key");
    await writeFile(keyFilePath, validHex);

    const opts: KeyOptions = { key: keyFilePath, storageRoot: testDir };
    const result = await resolvePrivateKey(opts);
    expect(result).toBeInstanceOf(Uint8Array);
    expect(result.length).toBe(32);
  });

  // --- error path: no key anywhere ---

  test("throws when no key is found", async () => {
    const emptyRoot = join(testDir, "empty-root");
    await mkdir(emptyRoot, { recursive: true });

    const opts: KeyOptions = { storageRoot: emptyRoot };
    await expect(resolvePrivateKey(opts)).rejects.toThrow("Missing Identity Key");
  });

  // --- error path: key is an invalid hex string ---

  test("throws when the explicit key is not valid hex and not a file path", async () => {
    const opts: KeyOptions = { key: "definitely-not-hex-or-a-file", storageRoot: testDir };
    await expect(resolvePrivateKey(opts)).rejects.toThrow("Private Key must be a 64-char hex string or a valid file path");
  });

  // --- error path: key file contains invalid hex ---

  test("throws when identity.key file contains invalid hex content", async () => {
    const storageRoot = join(testDir, "bad-identity-key");
    await mkdir(storageRoot, { recursive: true });
    await writeFile(join(storageRoot, "identity.key"), "not-valid-hex-content");

    const opts: KeyOptions = { storageRoot };
    await expect(resolvePrivateKey(opts)).rejects.toThrow();
  });

  // --- priority order ---

  test("prefers explicit key option over identity.key file", async () => {
    const storageRoot = join(testDir, "priority-test");
    await mkdir(storageRoot, { recursive: true });
    // identity.key contains an all-zeros key
    const fileKey = "0".repeat(64);
    await writeFile(join(storageRoot, "identity.key"), fileKey);

    // explicit key is all 'a's — different from file key
    const explicitKey = "a".repeat(64);
    const opts: KeyOptions = { key: explicitKey, storageRoot };
    const result = await resolvePrivateKey(opts);

    // Should be decoded from the explicit 'a's key, not the '0's file key
    const expectedBytes = new Uint8Array(Buffer.from(explicitKey, "hex"));
    expect(result).toEqual(expectedBytes);
  });
});
