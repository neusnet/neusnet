import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerFileTools } from "./tools/files.js";
import { registerDocsTools } from "./tools/docs.js";
import { registerDirTools } from "./tools/dir.js";
import { registerSearchTools } from "./tools/search.js";
import { registerWriteTools } from "./tools/write.js";
import { registerAstTool } from "./tools/ast.js";

const server = new McpServer(
  { name: "neusnet-code-awareness", version: "1.0.0" },
  {
    capabilities: { tools: {}, resources: {} },
    instructions:
      "Code awareness server for neusnet. Start by calling list_docs to get an overview of the project documentation. Use read_file to read file contents and list_directory to explore directory structure.",
  }
);

registerFileTools(server);
registerDocsTools(server);
registerDirTools(server);
registerSearchTools(server);
registerWriteTools(server);
registerAstTool(server);

const transport = new StdioServerTransport();
await server.connect(transport);
