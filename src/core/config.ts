import { existsSync, readFileSync, lstatSync } from "fs";
import { homedir } from "os";
import { dirname, join } from "path";
import { Logger } from "./logger";
import type { SystemError } from "../types";

const log = new Logger("config");

/**
 * 'Git-style' logic to locate the root of the project
 *
 * @param startDir {string} directory to start searching from
 * @returns {string | null} The root of the project, or null if not found.
 */
export function findProjectRoot(startDir: string = process.cwd()): string | null {
  let curr = startDir;

  while (true) {
    // Look for markers in the current directory
    const markers = [
      join(curr, ".neus"),
      join(curr, "neusnet.manifest.json"),
      join(curr, "neus.conf"),
      join(curr, "neus.config")
    ];

    // If a marker is found, this curr is the project root
    if (markers.some(m => existsSync(m))) {
      return curr;
    }

    const parent = dirname(curr);

    // If parent is the same as current, it has hit the top (e.g '/');
    if (parent === curr) break;

    // Climb up levels and try again
    curr = parent;
  }

  return null;
}

/**
 * Parse a .env file content
 *
 * @param content {string} The content of the .env file.
 * @returns {Record<string, string>} The parsed environment variables.
 */
function parseEnv(content: string): Record<string, string> {
  const env: Record<string, string> = {};
  content.split("\n").forEach(line => {
    // Remove comments and trim whitespace
    const cleanLine = line.split("#")[0]!.trim();

    // Skip empty lines
    if (!cleanLine) return;

    // Split on the first '='
    const index = cleanLine.indexOf("=");
    if (index === -1) return;
    const key = cleanLine.slice(0, index).trim();
    let val = cleanLine.slice(index + 1).trim();

    // Handle quotes (remove matched " or ')
    if ((val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }

    if (key) env[key] = val;
  });

  return env;
}

/**
 * Load .env configuration files from multiple levels.
 *
 * @description
 * Hierarchy (First one wins for each variable):
 * 1. Project-level: neus.conf or neus.config found via findProjectRoot()
 * 2. User-level: ~/.neus/neus.conf
 * 3. System-level: /etc/neus/neus.conf
 *
 * It will not overwrite existing environment variables.
 *
 * @returns {void}
 */
export function loadProjectEnv(): void {
  // 1. Project-level context (via traversal)
  const root = findProjectRoot();
  if (root) {
    let envPath = join(root, "neus.conf");
    if (!existsSync(envPath)) {
      envPath = join(root, "neus.config");
    }
    loadEnvFile(envPath);
  }

  // 2. User-level config (~/.neus/neus.conf)
  const userConfig = join(homedir(), ".neus", "neus.conf");
  loadEnvFile(userConfig);

  // 3. System-level config (/etc/neus/neus.conf)
  const systemConfig = "/etc/neus/neus.conf";
  loadEnvFile(systemConfig);
}

/**
 * Internal helper to parse and apply env variables.
 *
 * @description
 * This function will parse and apply env variables.
 *
 * @param path The path to the .env file.
 * @returns {void}
 */
function loadEnvFile(path: string): void {
  try {
    if (!existsSync(path) || !lstatSync(path).isFile()) {
      return;
    }

    const env = parseEnv(readFileSync(path, "utf-8"));
    for (const [key, value] of Object.entries(env)) {
      // Only assign value if it isn't already set
      if (!process.env[key]) {
        process.env[key] = (key === "NEUS_STORAGE" || key === "NEUS_LOG_PATH") ? expandTilde(value) : value;
      }
    }
  } catch (err: unknown) {
    const error = err as SystemError;
    if (error.code === "EACCES") {
      log.error(`Permission denied: Cannot read configuration file at ${path}`);
    } else {
      log.error(`Failed to load configuration file at ${path}: ${error.message}`);
    }
  }
}

/**
 * Checks if a configuration file exists (either local or global)
 *
 * @description
 * This function will check if a configuration file exists (either local or global)
 *
 * @returns {boolean} True if a configuration file exists, false otherwise.
 */
export function isConfigAvailable(): boolean {
  // Check project level
  const root = findProjectRoot();
  if (root) {
    if (existsSync(join(root, "neus.conf")) || existsSync(join(root, "neus.config"))) {
      const p = existsSync(join(root, "neus.conf")) ? join(root, "neus.conf") : join(root, "neus.config");
      if (lstatSync(p).isFile()) return true;
    }
  }

  // Check user level
  const userConfig = join(homedir(), ".neus", "neus.conf");
  if (existsSync(userConfig) && lstatSync(userConfig).isFile()) return true;

  // Check system level
  const systemConfig = "/etc/neus/neus.conf";
  if (existsSync(systemConfig) && lstatSync(systemConfig).isFile()) return true;

  return false;
}

/**
 * Expands the '~' character to the user's home directory
 *
 * @param path
 * @returns {string} The expanded path.
 */
export function expandTilde(path: string): string {
  if (path.startsWith("~")) {
    return join(homedir(), path.slice(1));
  }
  return path;
}

/**
 * Returns the maximum memory limit for the Bun process in bytes.
 * Defaults to 512MB if not specified via BUN_JSC_maxHeapSize.
 *
 * @description
 * This function will return the maximum memory limit for the Bun process.
 * It will not overwrite existing environment variables.
 *
 * @returns {number} The maximum memory limit for the Bun process in bytes.
 */
export function getMemoryLimit(): number {
  const envLimit = process.env.BUN_JSC_maxHeapSize;
  if (envLimit) {
    const bytes = parseInt(envLimit);
    if (!isNaN(bytes) && String(bytes) === envLimit) return bytes;

    // Handle human-readable formats (e.g., 512M)
    const match = envLimit.match(/^(\d+)([KMG]?)$/i);
    if (match) {
      const num = parseInt(match[1]!);
      const unit = (match[2] || "").toUpperCase();
      const multipliers: Record<string, number> = { "": 1, "K": 1024, "M": 1024 * 1024, "G": 1024 * 1024 * 1024 };
      return num * (multipliers[unit] || 1);
    }
  }

  return 512 * 1024 * 1024; // 512MB Default
}
