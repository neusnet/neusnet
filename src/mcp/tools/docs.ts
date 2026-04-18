import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { collectFiles, DOCS_DIR } from "./utils.js";

/**
 * Docs tool — list_docs
 *
 * Scans the project's /docs directory and returns all Markdown files found.
 * Intended as the first call when an agent bootstraps, giving it an index of
 * available documentation before reading individual files.
 */
export function registerDocsTools(server: McpServer) {
  server.registerTool(
    "list_docs",
    {
      description: "List all documentation files in the project. Call this first when bootstrapping to understand the project.",
      inputSchema: {},
    },
    async () => {
      try {
        const files = await collectFiles(DOCS_DIR, "*.md");
        const relative = files.map((f) => f.replace(DOCS_DIR + "/", "docs/"));
        return { content: [{ type: "text", text: relative.join("\n") }] };
      } catch (err: any) {
        return { content: [{ type: "text", text: `Error listing docs: ${err.message}` }], isError: true };
      }
    }
  );
}
