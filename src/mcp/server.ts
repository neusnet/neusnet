import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve, extname } from "node:path";
import { Parser, Language } from "web-tree-sitter";

const server = new McpServer(
  { name: "neusnet-code-awareness", version: "1.0.0" },
  {
    capabilities: { tools: {}, resources: {} },
    instructions:
      "Code awareness server for neusnet. Start by calling list_docs to get an overview of the project documentation. Use read_file to read file contents and list_directory to explore directory structure.",
  }
);

const DOCS_DIR = new URL("../../docs", import.meta.url).pathname;
const WASMS_DIR = new URL("../../node_modules/tree-sitter-wasms/out", import.meta.url).pathname;

const EXT_TO_LANG: Record<string, string> = {
  ".ts": "typescript", ".tsx": "tsx", ".js": "javascript", ".mjs": "javascript",
  ".py": "python", ".rs": "rust", ".go": "go", ".java": "java",
  ".c": "c", ".cpp": "cpp", ".cs": "c_sharp", ".rb": "ruby",
  ".json": "json", ".css": "css", ".html": "html", ".sh": "bash",
};

const WASM_PATH = new URL("../../node_modules/web-tree-sitter/web-tree-sitter.wasm", import.meta.url).pathname;
const langCache = new Map<string, Language>();
let parserInitialized = false;

async function ensureParser() {
  if (!parserInitialized) {
    await Parser.init({ locateFile: () => WASM_PATH });
    parserInitialized = true;
  }
}

async function getLanguage(lang: string): Promise<Language> {
  if (langCache.has(lang)) return langCache.get(lang)!;
  const language = await Language.load(`${WASMS_DIR}/tree-sitter-${lang}.wasm`);
  langCache.set(lang, language);
  return language;
}

function nodeToJson(node: import("web-tree-sitter").Node): unknown {
  const obj: Record<string, unknown> = { type: node.type, start: node.startPosition, end: node.endPosition };
  if (node.childCount === 0) obj.text = node.text;
  else obj.children = Array.from({ length: node.childCount }, (_, i) => nodeToJson(node.child(i)!));
  return obj;
}

server.registerTool(
  "parse_ast",
  {
    description:
      "Parse a source file (or inline code) into an Abstract Syntax Tree using tree-sitter. " +
      "Supported languages: typescript, tsx, javascript, python, rust, go, java, c, cpp, c_sharp, ruby, json, css, html, bash.",
    inputSchema: {
      language: z.string().describe("tree-sitter language name, e.g. 'typescript', 'python', 'rust'"),
      path: z.string().optional().describe("Absolute or relative path to the file to parse"),
      code: z.string().optional().describe("Inline source code to parse (used when path is not provided)"),
    },
  },
  async ({ language, path: filePath, code }) => {
    try {
      const source = filePath ? await readFile(resolve(filePath), "utf-8") : code;
      if (!source) return { content: [{ type: "text", text: "Provide either 'path' or 'code'." }], isError: true };

      await ensureParser();
      const lang = await getLanguage(language);
      const parser = new Parser();
      parser.setLanguage(lang);
      const tree = parser.parse(source);
      if (!tree) throw new Error("tree-sitter returned null — unsupported language or empty input");
      const ast = nodeToJson(tree.rootNode);
      return { content: [{ type: "text", text: JSON.stringify(ast, null, 2) }] };
    } catch (err: any) {
      return { content: [{ type: "text", text: `Error parsing AST: ${err.message}` }], isError: true };
    }
  }
);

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
      return {
        content: [{ type: "text", text: relative.join("\n") }],
      };
    } catch (err: any) {
      return {
        content: [{ type: "text", text: `Error listing docs: ${err.message}` }],
        isError: true,
      };
    }
  }
);

server.registerTool(
  "read_file",
  {
    description: "Read the contents of a file at the given path",
    inputSchema: { path: z.string().describe("Absolute or relative path to the file") },
  },
  async ({ path }) => {
    const resolved = resolve(path);
    try {
      const contents = await readFile(resolved, "utf-8");
      return {
        content: [{ type: "text", text: contents }],
      };
    } catch (err: any) {
      return {
        content: [{ type: "text", text: `Error reading file: ${err.message}` }],
        isError: true,
      };
    }
  }
);

server.registerTool(
  "list_directory",
  {
    description: "List files and subdirectories in the given directory",
    inputSchema: {
      path: z.string().describe("Absolute or relative path to the directory"),
      recursive: z
        .boolean()
        .optional()
        .default(false)
        .describe("Whether to recurse into subdirectories"),
    },
  },
  async ({ path, recursive }) => {
    const resolved = resolve(path);
    try {
      const entries = await listDir(resolved, recursive);
      return {
        content: [{ type: "text", text: entries.join("\n") }],
      };
    } catch (err: any) {
      return {
        content: [
          { type: "text", text: `Error listing directory: ${err.message}` },
        ],
        isError: true,
      };
    }
  }
);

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
    const resolved = resolve(dir);
    try {
      const regex = new RegExp(pattern);
      const files = await collectFiles(resolved, globPattern);
      const results: string[] = [];
      for (const file of files) {
        const contents = await readFile(file, "utf-8").catch(() => null);
        if (contents === null) continue;
        const lines = contents.split("\n");
        lines.forEach((line, i) => {
          if (regex.test(line)) {
            results.push(`${file}:${i + 1}: ${line}`);
          }
        });
      }
      return {
        content: [{ type: "text", text: results.length ? results.join("\n") : "No matches found." }],
      };
    } catch (err: any) {
      return {
        content: [{ type: "text", text: `Error searching files: ${err.message}` }],
        isError: true,
      };
    }
  }
);

async function collectFiles(dir: string, globPattern?: string): Promise<string[]> {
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

const transport = new StdioServerTransport();
await server.connect(transport);
