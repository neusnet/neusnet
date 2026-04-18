import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

/**
 * File tool — read_file
 *
 * Reads and returns the full contents of a single file at the given path.
 * Accepts absolute or relative paths.
 */
export function registerFileTools(server: McpServer) {
  server.registerTool(
    "read_file",
    {
      description: "Read the contents of a file at the given path",
      inputSchema: { path: z.string().describe("Absolute or relative path to the file") },
    },
    async ({ path }) => {
      try {
        const contents = await readFile(resolve(path), "utf-8");
        return { content: [{ type: "text", text: contents }] };
      } catch (err: any) {
        return { content: [{ type: "text", text: `Error reading file: ${err.message}` }], isError: true };
      }
    }
  );
}
