import { ManagedProcess } from "./managed_process";

/**
 * Orchestrates the Neusnet stack by running both the Protocol Node and
 * the Web Gateway in separate processes, with automatic crash recovery.
 */
export function orchestrateServe(options: {
  storage: string;
  host: string;
  port: string;
  withDiscovery: boolean;
}) {
  const nodeArgs = [process.argv[1], "node", "--storage", options.storage, "--host", options.host] as string[];
  if (options.withDiscovery) nodeArgs.push("--with-discovery");

  const gatewayArgs = [
    process.argv[1],
    "gateway",
    "--port",
    options.port,
    "--storage",
    options.storage,
    "--host",
    options.host,
  ] as string[];

  const nodeProc = new ManagedProcess("Protocol Node", nodeArgs, "[Node] ");
  const gatewayProc = new ManagedProcess("Web Gateway", gatewayArgs, "[Gateway] ");

  nodeProc.start();
  gatewayProc.start();

  const cleanup = () => {
    const teal = "\x1b[38;5;30m";
    const reset = "\x1b[0m";
    console.log(`\n${teal}🛑 Shutting down Neusnet runtimes...${reset}`);
    nodeProc.kill();
    gatewayProc.kill();
    process.exit();
  };

  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);
}
