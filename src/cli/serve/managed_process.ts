import { spawn, type ChildProcess } from "child_process";

/**
 * Manages a child process with automatic restart capabilities.
 */
export class ManagedProcess {
  private proc: ChildProcess | null = null;
  private restartCount = 0;
  private maxRestarts = 5;
  private isShuttingDown = false;

  constructor(
    private name: string,
    private args: string[],
    private envPrefix: string
  ) { }

  start() {
    const proc = spawn("bun", this.args, {
      stdio: "inherit",
      env: { ...process.env, NEUS_LOG_PREFIX: this.envPrefix }
    });
    this.proc = proc;

    proc.on("exit", (code: number | null) => {
      if (this.isShuttingDown) return;

      if (code !== 0 && code !== null) {
        console.error(`\x1b[31m❌ ${this.name} crashed with code ${code}\x1b[0m`);
        this.handleCrash();
      }
    });
  }

  private handleCrash() {
    if (this.restartCount < this.maxRestarts) {
      this.restartCount++;
      const delay = Math.min(1000 * Math.pow(2, this.restartCount), 10000);
      console.log(`\x1b[33m[Watchdog] Restarting ${this.name} in ${delay}ms... (Attempt ${this.restartCount}/${this.maxRestarts})\x1b[0m`);
      setTimeout(() => this.start(), delay);
    } else {
      console.error(`\x1b[31m[Watchdog] ${this.name} failed too many times.\x1b[0m`);
      process.exit(1);
    }
  }

  kill() {
    this.isShuttingDown = true;
    this.proc?.kill();
  }
}
