import { describe, expect, spyOn, test } from "bun:test";
import { join } from "path";
import { ManagedProcess } from "../../src/cli/serve/managed_process";
import { Logger } from "../../src/core/logger";

describe("IPC Messaging Integrity", () => {
  const mockChildPath = join(import.meta.dir, "../mocks/ipc_child.ts");

  test("ManagedProcess correctly parses IPC messages from child", async () => {
    // Spy on the Logger to verify that messages are handled
    const infoSpy = spyOn(Logger.prototype, "info");

    // Instantiate ManagedProcess to run our mock child
    const processName = "TestNode";
    const managed = new ManagedProcess(
      processName,
      [mockChildPath], // args for 'bun'
      "TEST:"
    );

    // Start the process
    managed.start();

    // Wait for the mock child to emit its messages and exit
    // Total duration of mock child is ~500ms
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Cleanup
    managed.kill();

    // Verify 'ready' message
    expect(infoSpy).toHaveBeenCalledWith(expect.stringContaining("reported READY via IPC"));

    // Verify 'log' message
    expect(infoSpy).toHaveBeenCalledWith(expect.stringContaining("TEST:Test message from mock child"));

    // Verify 'status' message
    // Note: The logic in managed_process.ts only logs status every 600s.
    // Our mock sends uptime: 1200. Let's see if it triggered.
    // Line 70: if (roundedUptime % 600 === 0 && roundedUptime > 0 && roundedUptime !== this.lastLoggedUptime)
    expect(infoSpy).toHaveBeenCalledWith(expect.stringContaining("Stats: 3 buckets, 42 files (Uptime: 1200s)"));

    infoSpy.mockRestore();
  });

  test("Watchdog handles unexpected connection loss or crash", async () => {
    const errorSpy = spyOn(Logger.prototype, "error");

    // This child will exit with 1 immediately
    const crashPath = join(import.meta.dir, "../mocks/crash.ts");

    // Create the crash mock file dynamically for this test
    const crashCode = "process.exit(1);";
    await Bun.write(crashPath, crashCode);

    const managed = new ManagedProcess("Crasher", [crashPath], "CRASH:");

    managed.start();

    // Wait for crash detection (managed_process has a delay for restarts)
    await new Promise(resolve => setTimeout(resolve, 1500));

    managed.kill();

    // Verify crash was logged
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("Crasher crashed with code 1"));
    // Verify restart attempt
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("[Watchdog] Restarting Crasher"));

    errorSpy.mockRestore();

    // Clean up temporary file
    const fs = require("fs");
    if (fs.existsSync(crashPath)) fs.unlinkSync(crashPath);
  });
});
