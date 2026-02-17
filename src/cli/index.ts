#!/usr/bin/env bun
import { Command } from "commander";
import { loadProjectEnv } from "../core/config";

// 1. Load the environment context (Project .env > Global Config)
loadProjectEnv();

const program = new Command();

program
  .name("neus")
  .description("Neusnet CLI")
  .version("0.0.1-alpha");

program
  .command("serve")
  .description("Start the Neusnet daemon")
  .option("-p, --port <port>", "Port to listen on", process.env.NEUS_GATEWAY_PORT || "3000")
  .option("-s, --storage <path>", "Storage root directory", process.env.NEUS_STORAGE || "./.neus")
  .action(async (options) => {
    const { initializeStorage }  = await import("../core/storage");
    const { startDaemon } = await import("../server/daemon");

    const port = parseInt(options.port);
    const storageRoot = options.storage;

    try {
      await initializeStorage(storageRoot);
      await startDaemon(port, storageRoot);
    }
    catch (err) {
      console.error("Failed to start server:", err);
      process.exit(1);
    }
  });

program
  .command("gateway")
  .description("Start the Neusnet gateway")
  .option("-p, --port <port>", "Port to listen on", process.env.NEUS_GATEWAY_PORT || "3000")
  .option("-s, --storage <path>", "Storage root directory", process.env.NEUS_STORAGE || "./.neus")
  .action(async (options) => {
    const { initializeStorage }  = await import("../core/storage");
    const { startGateway } = await import("../server/daemon");

    const port = parseInt(options.port);
    const storageRoot = options.storage;

    try {
      await initializeStorage(storageRoot);
      await startGateway(port, null, storageRoot);
    }
    catch (err) {
      console.error("Failed to start gateway:", err);
      process.exit(1);
    }
  });

program
  .command("node")
  .description("Start the Neusnet node")
  .option("-p, --port <port>", "Port to listen on", "22123")
  .option("-s, --storage <path>", "Storage root directory", process.env.NEUS_STORAGE || "./.neus")
  .action(async (options) => {
    const { initializeStorage }  = await import("../core/storage");
    const { startNode } = await import("../server/daemon");

    const port = parseInt(options.port);
    const storageRoot = options.storage;

    try {
      await initializeStorage(storageRoot);
      await startNode(port, null, storageRoot);
    }
    catch (err) {
      console.error("Failed to start node:", err);
      process.exit(1);
    }
  });

program
  .command("publish")
  .description("Publish a folder to a Neusnet bucket")
  .argument("<folder>", "Folder to publish")
  .option("-b, --bucket <bucket>", "Bucket name", "root")
  .option("-p, --path <path>", "Path inside the bucket")
  .option("-s, --storage <storage>", "Storage root directory", process.env.NEUS_STORAGE || "./.neus")
  .option("-r, --replace", "Replace the entire bucket content instead of merging", false)
  .option("-d, --domain <domain>", "Domain name", process.env.NEUS_DOMAIN)
  .option("-k, --key <key>", "Private key", process.env.NEUS_KEY)
  .action(async (folder, options) => {
    const { publishAction } = await import("./publish/publish");
    await publishAction(folder, options);
  });

program
  .command("vfs")
  .description("Manage the virtual filesystem bridge (symlinks)")
  .option("-s, --storage <path>", "Storage root", process.env.NEUS_STORAGE || "~/neus")
  .option("-m, --mirror <domain>", "Build the view for a specific mirrored domain")
  .action(async (options) => {
    const { join } = await import("path");
    const { buildVfsBridge } = await import("../core/vfs");

    let manifestPath: string;
    let type: 'pool' | 'mirror' = 'pool';

    if (options.mirror) {
      // 1. Target the mirrored manifest
      // Path: storage/mirror/domain.com/neusnet.manifest.json
      manifestPath = join(options.storage, "mirror", options.mirror, "neusnet.manifest.json");
      type = 'mirror';
    } else {
      // 2. Default to the local origin manifest
      manifestPath = join(options.storage, "neusnet.manifest.json");
      type = 'pool';
    }

    const manifestFile = Bun.file(manifestPath);
    if (!(await manifestFile.exists())) {
      console.error(`❌ No manifest found at: ${manifestPath}`);

      if (options.mirror) {
        console.log(`Hint: Ensure you have mirrored ${options.mirror} before building its VFS view.`);
      }

      return;
    }

    try {
      const manifest = await manifestFile.json();
      await buildVfsBridge(manifest, options.storage, type);

      console.log(`✅ Virtual bridge rebuilt for [${type}/${manifest.domain}]`);
    } catch (err) {
      console.error(`❌ Failed to parse manifest at ${manifestPath}:`, err);
    }
  });

program.parseAsync(process.argv);
