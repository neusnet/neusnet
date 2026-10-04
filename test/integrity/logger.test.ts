import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { Logger } from "../../src/core/logger";

describe("Logger", () => {
  const testLogDir = join(import.meta.dir, "..", "test-logs");

  beforeAll(async () => {
    process.env.NEUS_LOG_PATH = testLogDir;
    process.env.NEUS_LOG_LEVEL = "DEBUG";
    if (existsSync(testLogDir)) {
      await rm(testLogDir, { recursive: true, force: true });
    }
  });

  afterAll(async () => {
    if (existsSync(testLogDir)) {
      await rm(testLogDir, { recursive: true, force: true });
    }
  });

  test("should create separate log files for different levels", async () => {
    const logger = new Logger("test");

    logger.debug("Debug message");
    logger.info("Info message");
    logger.warn("Warn message");
    logger.error("Error message");

    // Wait for async file writes
    await new Promise(resolve => setTimeout(resolve, 100));

    const files = await readdir(testLogDir);
    expect(files).toContain("debug.log");
    expect(files).toContain("info.log");
    expect(files).toContain("warn.log");
    expect(files).toContain("error.log");

    const infoContent = await readFile(join(testLogDir, "info.log"), "utf-8");
    expect(infoContent).toContain("[INFO] [TEST]: Info message");
  });

  test("should respect log level filtering", async () => {
    const filterDir = join(import.meta.dir, "..", "test-filter-logs");
    process.env.NEUS_LOG_PATH = filterDir;
    process.env.NEUS_LOG_LEVEL = "WARN";

    const logger = new Logger("filter");
    logger.info("Should not log");
    logger.warn("Should log");

    await new Promise(resolve => setTimeout(resolve, 100));

    if (existsSync(join(filterDir, "info.log"))) {
      const infoContent = await readFile(join(filterDir, "info.log"), "utf-8");
      expect(infoContent).not.toContain("Should not log");
    }

    const warnContent = await readFile(join(filterDir, "warn.log"), "utf-8");
    expect(warnContent).toContain("Should log");

    await rm(filterDir, { recursive: true, force: true });
  });
});
