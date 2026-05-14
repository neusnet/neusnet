import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerDocsTools } from "./tools/docs.js";
import { registerAstTool } from "./tools/ast.js";
import { registerSymbolTools } from "./tools/symbols.js";

const server = new McpServer(
  { name: "neusnet-code-awareness", version: "1.0.0" },
  {
    capabilities: { tools: {}, resources: {} },
    instructions:
      "Code awareness server for neusnet. Call list_docs for a project documentation overview. " +
      "Use parse_ast for single-file ASTs, get_symbols for a file's symbol outline, and " +
      "find_definition / find_references for project-wide symbol lookup (TS/TSX/JS, name-based).",
  }
);

registerDocsTools(server);
registerAstTool(server);
registerSymbolTools(server);

const transport = new StdioServerTransport();
await server.connect(transport);
