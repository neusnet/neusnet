import { brand } from "../utils/style";
import { ManagedProcess } from "./managed_process";

/**
 * Orchestrates the Neusnet stack by running both the Protocol Node and
 * the Web Gateway in separate processes, with automatic crash recovery.
 */
export function orchestrateServe(options: {
  storage: string;
  host: string;
  port: string;
}) {
  const nodeArgs = ["node", "--storage", options.storage, "--host", options.host] as string[];

  const gatewayArgs = [
    "gateway",
    "--port",
    options.port,
    "--storage",
    options.storage,
    "--host",
    options.host,
  ] as string[];

  const nodeProc = new ManagedProcess("Protocol Node", nodeArgs);
  const gatewayProc = new ManagedProcess("Web Gateway", gatewayArgs);

  nodeProc.start();
  gatewayProc.start();

  const cleanup = () => {
    console.log(`\n${brand("🛑 Shutting down Neusnet runtimes...")}`);
    nodeProc.kill();
    gatewayProc.kill();
    process.exit();
  };

  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);
}
