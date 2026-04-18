import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readdir } from "node:fs/promises";
import { join, resolve } from "node:path";

async function listDir(dir: string, recursive: boolean, prefix = ""): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const lines: string[] = [];
  for (const entry of entries) {
    const label = prefix + (entry.isDirectory() ? `${entry.name}/` : entry.name);
    lines.push(label);
    if (recursive && entry.isDirectory()) {
      const children = await listDir(join(dir, entry.name), true, prefix + "  ");
      lines.push(...children);
    }
  }
  return lines;
}

/**
 * Directory tool — list_directory
 *
 * Lists the files and subdirectories inside a given directory. Supports an
 * optional recursive mode that walks all nested subdirectories, indenting
 * entries to reflect the tree structure. Useful for exploring an unfamiliar
 * part of the codebase before deciding which files to read.
 */
export function registerDirTools(server: McpServer) {
  server.registerTool(
    "list_directory",
    {
      description: "List files and subdirectories in the given directory",
      inputSchema: {
        path: z.string().describe("Absolute or relative path to the directory"),
        recursive: z.boolean().optional().default(false).describe("Whether to recurse into subdirectories"),
      },
    },
    async ({ path, recursive }) => {
      try {
        const entries = await listDir(resolve(path), recursive);
        return { content: [{ type: "text", text: entries.join("\n") }] };
      } catch (err: any) {
        return { content: [{ type: "text", text: `Error listing directory: ${err.message}` }], isError: true };
      }
    }
  );

}
