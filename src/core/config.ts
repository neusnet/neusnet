import { existsSync, readFileSync } from "fs";
import { homedir } from "os";
import { dirname, join } from "path";

/**
 * 'Git-style' logic to locate the root of the project
 *
 * @param startDir directory to start searching from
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
 * @param content
 * @returns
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
 * Load .env file from project root
 *
 * @description
 * This function will load .env file from project root
 * It will not overwrite existing environment variables
 */
export function loadProjectEnv() {
  const root = findProjectRoot();

  // 1. Project-level context
  if (root) {
    let envPath = join(root, "neus.conf");
    if (!existsSync(envPath)) {
      envPath = join(root, "neus.config");
    }
    if (existsSync(envPath)) {
      loadEnvFile(envPath);
    }
  }

  // 2. Docker-specific fallback: Many container environments map config to /app/neus.conf
  const dockerConfig = "/app/neus.conf";
  if (existsSync(dockerConfig)) {
    loadEnvFile(dockerConfig);
  }

  // 3. Global config (~/.neus/neus.conf)
  const globalConfig = join(homedir(), ".neus", "neus.conf");
  if (existsSync(globalConfig)) {
    loadEnvFile(globalConfig);
  }
}

/**
 * Internal helper to parse and apply env variables.
 */
function loadEnvFile(path: string) {
  const env = parseEnv(readFileSync(path, "utf-8"));
  for (const [key, value] of Object.entries(env)) {
    // Only assign value if it isn't already set
    if (!process.env[key]) {
      process.env[key] = (key === "NEUS_STORAGE") ? expandTilde(value) : value;
    }
  }
}

/**
 * Checks if a configuration file exists (either local or global)
 */
export function isConfigAvailable(): boolean {
  const root = findProjectRoot();
  if (root) {
    if (existsSync(join(root, "neus.conf")) || existsSync(join(root, "neus.config"))) {
      return true;
    }
  }

  const globalConfig = join(homedir(), ".neus", "neus.conf");
  return existsSync(globalConfig);
}

/**
 * Expands the '~' character to the user's home directory
 *
 * @param path
 * @returns
 */
export function expandTilde(path: string): string {
  if (path.startsWith("~")) {
    return join(homedir(), path.slice(1));
  }
  return path;
}
