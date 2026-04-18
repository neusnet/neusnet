import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { collectFiles } from "./utils.js";

/**
 * Search tool — search_files
 *
 * Runs a regex pattern across every file in a directory, returning each
 * matching line with its file path and line number (grep-style output).
 * An optional glob filter (e.g. "*.ts") limits which files are scanned.
 * Useful for locating symbol usages, string literals, or patterns across
 * the codebase without reading files one by one.
 */
export function registerSearchTools(server: McpServer) {
  server.registerTool(
    "search_files",
    {
      description: "Search for a regex pattern across files in a directory, returning matching lines with file and line number",
      inputSchema: {
        path: z.string().describe("Directory to search in"),
        pattern: z.string().describe("Regular expression pattern to search for"),
        glob: z.string().optional().describe("Glob pattern to filter files (e.g. '*.ts')"),
      },
    },
    async ({ path: dir, pattern, glob: globPattern }) => {
      try {
        const regex = new RegExp(pattern);
        const files = await collectFiles(resolve(dir), globPattern);
        const results: string[] = [];
        for (const file of files) {
          const contents = await readFile(file, "utf-8").catch(() => null);
          if (contents === null) continue;
          contents.split("\n").forEach((line, i) => {
            if (regex.test(line)) results.push(`${file}:${i + 1}: ${line}`);
          });
        }
        return { content: [{ type: "text", text: results.length ? results.join("\n") : "No matches found." }] };
      } catch (err: any) {
        return { content: [{ type: "text", text: `Error searching files: ${err.message}` }], isError: true };
      }
    }
  );
}
