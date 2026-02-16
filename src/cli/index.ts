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
  });

program
  .command("publish")
  .description("Publish a folder to a Neusnet bucket")
  .argument("<folder>", "Folder to publish")
  .option("-b, --bucket <bucket>", "Bucket name")
  .option("-p, --path <path>", "Path inside the bucket")
  .option("-s, --storage <storage>", "Storage root directory", "./.neus")
  .option("-r, --replace", "Replace the entire bucket content instead of merging", false)
  .option("-d, --domain <domain>", "Domain name")
  .option("-k, --key <key>", "Private key")
  .action(async (folder, options) => {
    const { publishAction } = await import("./publish/publish");
    await publishAction(folder, options);
  });

program.parseAsync(process.argv);
