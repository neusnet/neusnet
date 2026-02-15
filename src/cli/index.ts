#!/usr/bin/env bun

import { Command } from "commander";

const program = new Command();

program
  .name("neus")
  .description("Neusnet CLI")
  .version("0.0.1-alpha");

program
  .command("serve")
  .description("Start the Neusnet server daemon")
  .option("-p, --port <port>", "Port to listen on", "3000")
  .option("-s, --storage <path>", "Storage root directory", "./.neus")
  .action(async (options) => {
    const { initializeStorage }  = await import("../core/storage");
    const { startDaemon } = await import("../server/daemon");

    const port = parseInt(options.port);
    const storageRoot = options.storage;

    try {
      await initializeStorage(storageRoot);
      await startDaemon(port, storageRoot);

      console.log(`Starting Neusnet server on port ${port}...`);
      console.log(`Neusnet storage initialized at: ${storageRoot}`);
    }
    catch (err) {
      console.error("Failed to start server:", err);
      process.exit(1);
    }
  })

program.parseAsync(process.argv);
