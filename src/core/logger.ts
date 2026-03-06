import { appendFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";

export enum LogLevel {
  DEBUG = 0,
  INFO = 1,
  WARN = 2,
  ERROR = 3,
}

const LEVEL_NAMES = ["DEBUG", "INFO", "WARN", "ERROR"];

export class Logger {
  private logPath: string;
  private minLevel: LogLevel;

  constructor(private scope: string) {
    this.logPath = process.env.NEUS_LOG_PATH || join(process.cwd(), "logs");
    this.minLevel = this.parseLogLevel(process.env.NEUS_LOG_LEVEL || "INFO");
  }

  private parseLogLevel(level: string): LogLevel {
    switch (level.toUpperCase()) {
      case "DEBUG": return LogLevel.DEBUG;
      case "INFO": return LogLevel.INFO;
      case "WARN": return LogLevel.WARN;
      case "ERROR": return LogLevel.ERROR;
      default: return LogLevel.INFO;
    }
  }

  private async writeToFile(level: LogLevel, message: string) {
    try {
      const fileName = `${LEVEL_NAMES[level]!.toLowerCase()}.log`;
      const fullPath = join(this.logPath, fileName);
      await mkdir(dirname(fullPath), { recursive: true });
      await appendFile(fullPath, message + "\n");
    } catch (err) {
      // Fallback: if file writing fails, output is directed to stdout/stderr.
      console.error(`[LOGGER_INTERNAL_ERROR]: Failed to write to log file: ${err}`);
    }
  }

  private format(level: LogLevel, message: string): string {
    const timestamp = new Date().toISOString();
    const levelName = LEVEL_NAMES[level];
    return `[${timestamp}] [${levelName}] [${this.scope.toUpperCase()}]: ${message}`;
  }

  private log(level: LogLevel, message: string) {
    if (level < this.minLevel) return;

    const formatted = this.format(level, message);

    // Stdout/Stderr output
    if (level >= LogLevel.ERROR) {
      console.error(formatted);
    } else {
      console.log(formatted);
    }

    // Async file write (fire and forget for performance)
    this.writeToFile(level, formatted);

    // IPC output for unified orchestration
    if (process.send) {
      process.send({ type: "log", payload: formatted });
    }
  }

  debug(message: string) { this.log(LogLevel.DEBUG, message); }
  info(message: string) { this.log(LogLevel.INFO, message); }
  warn(message: string) { this.log(LogLevel.WARN, message); }
  error(message: string, error?: unknown) {
    let msg = message;
    if (error) {
      msg += ` - ${error instanceof Error ? error.stack : String(error)}`;
    }
    this.log(LogLevel.ERROR, msg);
  }
}
