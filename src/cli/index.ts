#!/usr/bin/env bun
import { Command } from "commander";
import { expandTilde, isConfigAvailable, loadProjectEnv } from "../core/config";

import logoBody from "./assets/banner.txt";

// 1. Load the environment context (Project .env > Global Config)
loadProjectEnv();

const program = new Command();

/**
 * Returns the Neusnet ASCII logo in teal.
 */
function getLogo() {
  const teal = "\x1b[38;5;30m"; // True Teal in 256-color palettes
  const reset = "\x1b[0m";
  return `${teal}${logoBody}${reset}\n`;
}

/**
 * Ensures that a configuration file exists.
 */
function verifyConfig() {
  if (!isConfigAvailable()) {
    console.error(`\x1b[31m❌ Error:\x1b[0m Configuration file 'neus.conf' not found.`);
    console.error(`The protocol requires a configuration file to identify your node and storage pool.`);
    console.error(`Run 'neus init' to set up your identity or create a 'neus.conf' file.`);
    process.exit(1);
  }
}

// 2. Configure Program
program
  .name("neus")
  .description("Neusnet CLI")
  .version("0.0.1-alpha")
  .addHelpText('before', getLogo());

program
  .command("init")
  .description("Initialize a new Neusnet project and identity")
  .option("-d, --domain <domain>", "The domain name", process.env.NEUS_DOMAIN || "localhost")
  .option("-s, --storage <path>", "Storage root", process.env.NEUS_STORAGE || "~/neus")
  .action(async (options) => {
    const { initAction } = await import("./init/init");
    const storageRoot = expandTilde(options.storage);
    await initAction({ ...options, storageRoot });
  });

program
  .command("id")
  .description("Display the current node's identity and public key")
  .option("-s, --storage <path>", "Storage root directory", process.env.NEUS_STORAGE || "~/neus")
  .action(async (options) => {
    const { idAction } = await import("./init/id");
    const { expandTilde } = await import("../core/config");
    const storageRoot = expandTilde(options.storage);
    await idAction(storageRoot);
  });

program
  .command("serve")
  .description("Start the Neusnet daemon (Orchestrated)")
  .option("-p, --port <port>", "Gateway port", process.env.NEUS_GATEWAY_PORT || "3000")
  .option("-H, --host <host>", "Host to bind to", process.env.NEUS_HOST || "127.0.0.1")
  .option("-s, --storage <path>", "Storage root directory", process.env.NEUS_STORAGE || "~/neus")
  .option("--with-discovery", "Enable LAN discovery via mDNS", false)
  .option("--single-process", "Run everything in a single JS thread (low memory)", false)
  .action(async (options) => {
    verifyConfig();
    const storageRoot = expandTilde(options.storage);

    if (options.singleProcess) {
      const { initializeStorage } = await import("../core/storage");
      const { startDaemon } = await import("../server/daemon");
      const port = parseInt(options.port);
      await initializeStorage(storageRoot);
      await startDaemon(port, storageRoot, options.withDiscovery, options.host, "both");
      return;
    }

    const { spawn } = await import("child_process");
    const teal = "\x1b[38;5;30m";
    const reset = "\x1b[0m";

    console.log(`${teal}🌌 Neusnet Orchestrator: Lifting runtimes...${reset}`);

    // 1. Spawn Protocol Node
    const nodeArgs = [process.argv[1], "node", "--storage", options.storage, "--host", options.host];
    if (options.withDiscovery) nodeArgs.push("--with-discovery");

    const nodeProc = spawn("bun", nodeArgs, {
      stdio: "inherit",
      env: { ...process.env, NEUS_LOG_PREFIX: "[Node] " }
    });

    // 2. Spawn Web Gateway
    const gatewayArgs = [process.argv[1], "gateway", "--port", options.port, "--storage", options.storage, "--host", options.host];
    const gatewayProc = spawn("bun", gatewayArgs, {
      stdio: "inherit",
      env: { ...process.env, NEUS_LOG_PREFIX: "[Gateway] " }
    });

    const cleanup = () => {
      console.log(`\n${teal}🛑 Shutting down Neusnet runtimes...${reset}`);
      nodeProc.kill();
      gatewayProc.kill();
      process.exit();
    };

    process.on("SIGINT", cleanup);
    process.on("SIGTERM", cleanup);

    nodeProc.on("exit", (code) => {
        if (code !== 0) console.error(`❌ Protocol Node exited with code ${code}`);
        gatewayProc.kill();
        process.exit(code || 1);
    });

    gatewayProc.on("exit", (code) => {
        if (code !== 0) console.error(`❌ Web Gateway exited with code ${code}`);
        nodeProc.kill();
        process.exit(code || 1);
    });
  });

program
  .command("dev")
  .description("Start the Neusnet daemon in hot-reload mode")
  .option("-p, --port <port>", "Port to listen on", process.env.NEUS_GATEWAY_PORT || "3000")
  .option("-H, --host <host>", "Host to bind to", process.env.NEUS_HOST || "127.0.0.1")
  .option("-s, --storage <path>", "Storage root directory", process.env.NEUS_STORAGE || "~/neus")
  .option("--with-discovery", "Enable LAN discovery via mDNS", false)
  .action(async (options) => {
    verifyConfig();
    const { spawn } = await import("child_process");
    console.log("🔥 Starting Neusnet Daemon in hot-reload mode...");

    // Spawn the same CLI but with 'serve' command and --hot flag for bun
    const args = ["--hot", process.argv[1], "serve", "--port", options.port, "--host", options.host, "--storage", options.storage];
    if (options.withDiscovery) args.push("--with-discovery");

    const child = spawn("bun", args, {
      stdio: "inherit",
      env: process.env
    });

    child.on("close", (code) => {
      process.exit(code ?? 0);
    });
  });

program
  .command("gateway")
  .description("Start the Neusnet gateway (standalone)")
  .option("-p, --port <port>", "Port to listen on", process.env.NEUS_GATEWAY_PORT || "3000")
  .option("-H, --host <host>", "Host to bind to", process.env.NEUS_HOST || "127.0.0.1")
  .option("-s, --storage <path>", "Storage root directory", process.env.NEUS_STORAGE || "~/neus")
  .action(async (options) => {
    verifyConfig();
    const { initializeStorage } = await import("../core/storage");
    const { startDaemon } = await import("../server/daemon");

    const port = parseInt(options.port);
    const storageRoot = expandTilde(options.storage);

    try {
      await initializeStorage(storageRoot);
      await startDaemon(port, storageRoot, false, options.host, "gateway");
    }
    catch (err) {
      console.error("Failed to start gateway:", err);
      process.exit(1);
    }
  });

program
  .command("node")
  .description("Start the Neusnet protocol node (standalone)")
  .option("-p, --port <port>", "P2P Port", process.env.NEUS_PORT || "22123")
  .option("-H, --host <host>", "Host to bind to", process.env.NEUS_HOST || "127.0.0.1")
  .option("-s, --storage <path>", "Storage root directory", process.env.NEUS_STORAGE || "~/neus")
  .option("--with-discovery", "Enable LAN discovery via mDNS", false)
  .action(async (options) => {
    verifyConfig();
    const { initializeStorage } = await import("../core/storage");
    const { startDaemon } = await import("../server/daemon");

    const storageRoot = expandTilde(options.storage);
    process.env.NEUS_PORT = options.port; // Override env for startDaemon

    await initializeStorage(storageRoot);
    await startDaemon(0, storageRoot, options.withDiscovery, options.host, "node");
  });

program
  .command("publish")
  .description("Publish a folder to a Neusnet bucket")
  .argument("<folder>", "Folder to publish")
  .option("-b, --bucket <bucket>", "Bucket name", "root")
  .option("-a, --at <path>", "The virtual path location (e.g. docs/reports)", "")
  .option("-p, --path <path>", "Legacy alias for --at", "")
  .option("-s, --storage <storage>", "Storage root directory", process.env.NEUS_STORAGE || "~/neus")
  .option("-r, --replace", "Replace the entire bucket content instead of merging", false)
  .option("-d, --domain <domain>", "Domain name", process.env.NEUS_DOMAIN)
  .option("-k, --key <key>", "Private key")
  .option("--root", "Publish content to the literal domain root (bypasses bucket namespacing)", false)
  .action(async (folder, options) => {
    const { publishAction } = await import("./publish/publish");
    const storageRoot = expandTilde(options.storage);
    // Backward compatibility: use 'path' if 'at' is not provided
    const targetPath = options.at || options.path || "";
    await publishAction(folder, { ...options, storageRoot, path: targetPath });
  });

program
  .command("unpublish")
  .description("Unpublishes a file or folder from a Neusnet bucket")
  .argument("<at>", "The virtual location to remove (e.g. docs/outdated-report)")
  .option("-s, --storage <path>", "Storage root directory", process.env.NEUS_STORAGE || "~/neus")
  .option("-d, --domain <domain>", "Domain name", process.env.NEUS_DOMAIN)
  .option("-k, --key <key>", "Private key")
  .action(async (at, options) => {
    const { unpublishAction } = await import("./unpublish/unpublish");
    const storageRoot = expandTilde(options.storage);
    await unpublishAction(at, storageRoot, options);
  });

program
  .command("resolve")
  .description("Resolve a neus:// URI to a content hash")
  .argument("<uri>", "The neus:// URI to resolve")
  .option("-s, --storage <path>", "Storage root directory", process.env.NEUS_STORAGE || "~/neus")
  .action(async (uri, options) => {
    const { resolveAction } = await import("./resolve/resolve");
    const storageRoot = expandTilde(options.storage);
    await resolveAction(uri, { ...options, storageRoot });
  });

program
  .command("transfer")
  .description("Transfer a resource from a remote Neusnet node to the local filesystem")
  .argument("<uri>", "The neus:// URI of the resource to transfer")
  .option("-s, --storage <path>", "Storage root directory", process.env.NEUS_STORAGE || "~/neus")
  .option("-o, --output <path>", "Output path", "./")
  .option("-p, --peer <host>", "Directly connect to this peer (e.g. 127.0.0.1)")
  .option("-k, --key <key>", "The remote public key (bypasses DNS)")
  .option("--skip-verify", "Skip manifest signature verification (DANGEROUS: for local testing only)")
  .action(async (uri, options) => {
    const { transferAction } = await import("./transfer/transfer");
    const { expandTilde } = await import("../core/config");
    const storageRoot = expandTilde(options.storage);
    await transferAction(uri, storageRoot, options);
  });

program
  .command("export")
  .description("Extracts a file from the local Neusnet pool to the filesystem")
  .argument("<at>", "The virtual location to extract (e.g. docs/manual.pdf)")
  .option("-s, --storage <path>", "Storage root directory", process.env.NEUS_STORAGE || "~/neus")
  .option("-o, --output <path>", "Output path", "./")
  .action(async (at, options) => {
    const { exportAction } = await import("./export/export");
    const { expandTilde } = await import("../core/config");
    const storageRoot = expandTilde(options.storage);
    await exportAction(at, { ...options, storageRoot, output: options.output });
  });

program
  .command("vfs")
  .description("Manage the virtual filesystem bridge (symlinks)")
  .option("-s, --storage <path>", "Storage root", process.env.NEUS_STORAGE || "~/neus")
  .option("-m, --mirror <domain>", "Build the view for a specific mirrored domain")
  .action(async (options) => {
    const { vfsAction } = await import("./vfs/vfs");
    const storageRoot = expandTilde(options.storage);
    await vfsAction({ ...options, storageRoot });
  });

program
  .command("tree")
  .description("Visualizes the Merkle-DAG structure of a bucket or path")
  .argument("[uri]", "The neus:// URI to visualize", "neus://localhost/")
  .option("-s, --storage <path>", "Storage root", process.env.NEUS_STORAGE || "~/neus")
  .action(async (uri, options) => {
    const { treeAction } = await import("./tree/tree");
    const { expandTilde } = await import("../core/config");
    const storageRoot = expandTilde(options.storage);
    await treeAction(uri, storageRoot);
  });

program
  .command("mirror")
  .description("Mirror a remote Neusnet domain to the local pool and VFS")
  .argument("<domain>", "The domain to mirror")
  .option("-s, --storage <path>", "Storage root directory", process.env.NEUS_STORAGE || "~/neus")
  .option("-p, --peer <host>", "Directly connect to this peer (e.g. localhost:22123)")
  .option("-k, --key <key>", "The remote public key hex (bypasses DNS)")
  .option("-a, --at <path>", "Sync only this specific virtual path (e.g. docs/images)")
  .option("--skip-verify", "Bypass cryptographic signature verification (dangerous!)")
  .action(async (domain, options) => {
    const { mirrorAction } = await import("./mirror/mirror");
    const storageRoot = expandTilde(options.storage);
    await mirrorAction(domain, storageRoot, options);
  });

program
  .command("unmirror")
  .description("Remove a mirrored domain from the local node and VFS")
  .argument("<domain>", "The domain to unmirror")
  .option("-s, --storage <path>", "Storage root directory", process.env.NEUS_STORAGE || "~/neus")
  .action(async (domain, options) => {
    const { unmirrorAction } = await import("./mirror/unmirror");
    const { expandTilde } = await import("../core/config");
    const storageRoot = expandTilde(options.storage);
    await unmirrorAction(domain, storageRoot);
  });

program.parseAsync(process.argv).catch((err) => {
  if (err instanceof Error) {
    console.error(`❌ Error: ${err.message}`);
  } else {
    console.error(`❌ Unexpected Error:`, err);
  }
  process.exit(1);
});
