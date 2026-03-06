import { spawn, type ChildProcess } from "child_process";
import { Logger } from "../../core/logger";
import type { IPCMessage } from "../../types";

/**
 * Manages a child process with automatic restart capabilities.
 */
export class ManagedProcess {
  private log: Logger;

  private proc: ChildProcess | null = null;
  private restartCount = 0;
  private maxRestarts = 5;
  private isShuttingDown = false;
  private lastLoggedUptime = -1;

  constructor(
    private name: string,
    private args: string[],
    private envPrefix: string
  ) {
    // Standardized scope for the watchdog
    this.log = new Logger(`watchdog:${name.toLowerCase().replace(/\s+/g, "-")}`);
  }

  start() {
    const proc = spawn("bun", this.args, {
      // 0: stdin, 1: stdout, 2: stderr, 3: ipc
      stdio: ["inherit", "inherit", "inherit", "ipc"],
      env: { ...process.env, NEUS_LOG_PREFIX: this.envPrefix }
    });
    this.proc = proc;

    proc.on("message", (message: IPCMessage) => {
      this.handleMessage(message);
    });

    proc.on("exit", (code: number | null) => {
      if (this.isShuttingDown) return;

      if (code !== 0 && code !== null) {
        this.log.error(`\x1b[31m❌ ${this.name} crashed with code ${code}\x1b[0m`);
        this.handleCrash();
      }
    });
  }

  private handleCrash() {
    if (this.restartCount < this.maxRestarts) {
      this.restartCount++;
      const delay = Math.min(1000 * Math.pow(2, this.restartCount), 10000);
      this.log.error(`\x1b[33m[Watchdog] Restarting ${this.name} in ${delay}ms... (Attempt ${this.restartCount}/${this.maxRestarts})\x1b[0m`);
      setTimeout(() => this.start(), delay);
    } else {
      this.log.error(`\x1b[31m[Watchdog] ${this.name} failed too many times.\x1b[0m`);
      process.exit(1);
    }
  }

  private handleMessage(message: IPCMessage) {
    switch (message.type) {
      case "ready":
        this.log.info(`✅ ${this.name} reported READY via IPC`);
        break;
      case "status": {
        const { uptime, buckets, files } = message.payload;
        const roundedUptime = Math.floor(uptime);

        // Log a status summary every 600 seconds (10 minutes) of uptime
        if (roundedUptime % 600 === 0 && roundedUptime > 0 && roundedUptime !== this.lastLoggedUptime) {
          this.lastLoggedUptime = roundedUptime;
          this.log.info(`📊 ${this.name} Stats: ${buckets} buckets, ${files} files (Uptime: ${roundedUptime}s)`);
        }
        break;
      }
      case "log":
        this.log.info(`${this.envPrefix}${message.payload}`);
        break;
    }
  }

  kill() {
    this.isShuttingDown = true;
    this.proc?.kill();
  }
}
