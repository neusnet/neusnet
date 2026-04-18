import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Parser, Language } from "web-tree-sitter";

const WASMS_DIR = new URL("../../../../node_modules/tree-sitter-wasms/out", import.meta.url).pathname;
const WASM_PATH = new URL("../../../../node_modules/web-tree-sitter/web-tree-sitter.wasm", import.meta.url).pathname;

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

/**
 * AST (Abstract Syntax Tree) tool — parse_ast
 *
 * An Abstract Syntax Tree is a structured, hierarchical representation of
 * source code. Each node in the tree represents a language construct (e.g.
 * function declaration, variable assignment, expression), stripped of
 * formatting details like whitespace and comments. It is the primary way
 * compilers, linters, and code analysis tools understand code semantically.
 *
 * This tool uses tree-sitter to parse a file or inline code snippet into its
 * AST and returns it as JSON. Useful for understanding code structure,
 * extracting symbols, or building code-aware features.
 */
export function registerAstTool(server: McpServer) {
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
        return { content: [{ type: "text", text: JSON.stringify(nodeToJson(tree.rootNode), null, 2) }] };
      } catch (err: any) {
        return { content: [{ type: "text", text: `Error parsing AST: ${err.message}` }], isError: true };
      }
    }
  );
}
