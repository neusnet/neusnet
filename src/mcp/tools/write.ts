import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { writeFile, unlink, mkdir, rename } from "node:fs/promises";
import { resolve, relative } from "node:path";

/**
 * Write tools — write_file, delete_file, create_directory, move_file
 *
 * Provides write access to the local filesystem, scoped strictly to a root
 * jail directory. Any path that resolves outside that root is rejected before
 * any operation is attempted, preventing accidental or malicious writes to
 * the broader filesystem.
 *
 * Intended for localhost use only.
 */

const ROOT_JAIL = resolve(process.env.MCP_ROOT ?? process.cwd());

function assertInsideJail(path: string): string {
  const resolved = resolve(path);
  const rel = relative(ROOT_JAIL, resolved);
  if (rel.startsWith("..") || resolve(ROOT_JAIL, rel) !== resolved) {
    throw new Error(`Path is outside the allowed root: ${ROOT_JAIL}`);
  }
  return resolved;
}

export function registerWriteTools(server: McpServer) {
  server.registerTool(
    "write_file",
    {
      description: "Write content to a file, creating it if it does not exist or overwriting it if it does. Restricted to the server root directory.",
      inputSchema: {
        path: z.string().describe("Absolute or relative path to the file"),
        content: z.string().describe("Content to write"),
      },
    },
    async ({ path, content }) => {
      try {
        const safe = assertInsideJail(path);
        await writeFile(safe, content, "utf-8");
        return { content: [{ type: "text", text: `Written: ${safe}` }] };
      } catch (err: any) {
        return { content: [{ type: "text", text: `Error writing file: ${err.message}` }], isError: true };
      }
    }
  );

  server.registerTool(
    "delete_file",
    {
      description: "Delete a file at the given path. Restricted to the server root directory.",
      inputSchema: {
        path: z.string().describe("Absolute or relative path to the file to delete"),
      },
    },
    async ({ path }) => {
      try {
        const safe = assertInsideJail(path);
        await unlink(safe);
        return { content: [{ type: "text", text: `Deleted: ${safe}` }] };
      } catch (err: any) {
        return { content: [{ type: "text", text: `Error deleting file: ${err.message}` }], isError: true };
      }
    }
  );

  server.registerTool(
    "create_directory",
    {
      description: "Create a directory, including any missing parent directories. Restricted to the server root directory.",
      inputSchema: {
        path: z.string().describe("Absolute or relative path to the directory to create"),
      },
    },
    async ({ path }) => {
      try {
        const safe = assertInsideJail(path);
        await mkdir(safe, { recursive: true });
        return { content: [{ type: "text", text: `Created: ${safe}` }] };
      } catch (err: any) {
        return { content: [{ type: "text", text: `Error creating directory: ${err.message}` }], isError: true };
      }
    }
  );

  server.registerTool(
    "move_file",
    {
      description: "Move or rename a file or directory. Both source and destination must be inside the server root directory.",
      inputSchema: {
        from: z.string().describe("Current path of the file or directory"),
        to: z.string().describe("Destination path"),
      },
    },
    async ({ from, to }) => {
      try {
        const safeFrom = assertInsideJail(from);
        const safeTo = assertInsideJail(to);
        await rename(safeFrom, safeTo);
        return { content: [{ type: "text", text: `Moved: ${safeFrom} → ${safeTo}` }] };
      } catch (err: any) {
        return { content: [{ type: "text", text: `Error moving file: ${err.message}` }], isError: true };
      }
    }
  );
}
