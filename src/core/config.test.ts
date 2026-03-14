import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import { expandTilde, isConfigAvailable, loadProjectEnv, getMemoryLimit } from "./config";
import { homedir } from "os";

describe("Configuration Engine", () => {
  const testDir = join(import.meta.dir, "../../test/config");

  // Keep a copy of original process.env
  const originalEnv = { ...process.env };

  beforeAll(async () => {
    await mkdir(testDir, { recursive: true });
  });

  afterEach(() => {
    // Restore original env
    process.env = { ...originalEnv };
  });

  afterAll(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  test("expandTilde correctly expands ~ to homedir", () => {
    const home = homedir();
    expect(expandTilde("~/neus")).toBe(join(home, "neus"));
    expect(expandTilde("/var/lib/neus")).toBe("/var/lib/neus");
  });

  test("getMemoryLimit parses BUN_JSC_maxHeapSize", () => {
    process.env.BUN_JSC_maxHeapSize = "1024M";
    expect(getMemoryLimit()).toBe(1024 * 1024 * 1024);

    process.env.BUN_JSC_maxHeapSize = "2G";
    expect(getMemoryLimit()).toBe(2 * 1024 * 1024 * 1024);

    process.env.BUN_JSC_maxHeapSize = "invalid";
    expect(getMemoryLimit()).toBe(512 * 1024 * 1024); // default
  });

  test("loads configuration from file properly without overwriting existing env", async () => {
    const cwd = process.cwd();
    // Temporarily mock process.cwd to be inside the testDir so findProjectRoot uses it
    const originalCwd = process.cwd;
    process.cwd = () => testDir;

    try {
      // Create a marker file and a config file
      await writeFile(join(testDir, ".neus"), "");
      const configStr = `
# Comment
NEUS_PORT=8080
NEUS_STORAGE=~/custom_storage
OTHER_VAR="quotes"
`;
      await writeFile(join(testDir, "neus.conf"), configStr);

      // Pre-set a variable
      process.env.OTHER_VAR = "pre-set";
      // Clear out the variables to be loaded
      delete process.env.NEUS_PORT;
      delete process.env.NEUS_STORAGE;

      loadProjectEnv();

      expect(process.env.NEUS_PORT!).toBe("8080");
      expect(process.env.NEUS_STORAGE!).toBe(join(homedir(), "custom_storage"));
      // Should not overwrite
      expect(process.env.OTHER_VAR).toBe("pre-set");

      expect(isConfigAvailable()).toBe(true);
    } finally {
      process.cwd = originalCwd;
    }
  });
});
