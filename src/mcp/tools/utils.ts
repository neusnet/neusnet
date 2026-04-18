import { readdir } from "node:fs/promises";
import { join } from "node:path";

export const DOCS_DIR = new URL("../../../docs", import.meta.url).pathname;

export async function collectFiles(dir: string, globPattern?: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  const ext = globPattern?.startsWith("*.") ? globPattern.slice(1) : null;
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await collectFiles(full, globPattern));
    } else if (!ext || entry.name.endsWith(ext)) {
      files.push(full);
    }
  }
  return files;
}
