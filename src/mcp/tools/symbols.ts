import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { readFile, stat, readdir } from "node:fs/promises";
import { resolve, join, extname } from "node:path";
import { Parser, Language } from "web-tree-sitter";

const WASMS_DIR = new URL("../../../../node_modules/tree-sitter-wasms/out", import.meta.url).pathname;
const WASM_PATH = new URL("../../../../node_modules/web-tree-sitter/web-tree-sitter.wasm", import.meta.url).pathname;

const IGNORED_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "tmp", "logs", "coverage", ".next", ".cache", "out",
]);

const EXT_LANG: Record<string, "typescript" | "tsx" | "javascript"> = {
  ".ts": "typescript",
  ".mts": "typescript",
  ".cts": "typescript",
  ".tsx": "tsx",
  ".js": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".jsx": "tsx",
};

let parserInitialized = false;
const langCache = new Map<string, Language>();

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

type SymbolKind =
  | "function"
  | "class"
  | "interface"
  | "type"
  | "enum"
  | "variable"
  | "method"
  | "field";

type Definition = {
  name: string;
  kind: SymbolKind;
  file: string;
  line: number;
  column: number;
  exported: boolean;
};

type Reference = {
  name: string;
  file: string;
  line: number;
  column: number;
  isDefinition: boolean;
};

type FileIndex = {
  mtimeMs: number;
  definitions: Definition[];
  references: Reference[];
};

const fileIndex = new Map<string, FileIndex>();

async function walkSourceFiles(root: string): Promise<string[]> {
  const out: string[] = [];
  async function recurse(dir: string) {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
        await recurse(join(dir, entry.name));
      } else if (entry.isFile() && EXT_LANG[extname(entry.name)]) {
        out.push(join(dir, entry.name));
      }
    }
  }
  await recurse(root);
  return out;
}

function extractFromTree(
  rootNode: import("web-tree-sitter").Node,
  file: string,
): { definitions: Definition[]; references: Reference[] } {
  const definitions: Definition[] = [];
  const references: Reference[] = [];
  const defPositions = new Set<string>();

  function defKey(name: string, row: number, col: number) {
    return `${name}@${row}:${col}`;
  }

  function recordDef(nameNode: import("web-tree-sitter").Node | null, kind: SymbolKind, exported: boolean) {
    if (!nameNode) return;
    const t = nameNode.type;
    if (t !== "identifier" && t !== "type_identifier" && t !== "property_identifier") return;
    const row = nameNode.startPosition.row;
    const col = nameNode.startPosition.column;
    definitions.push({
      name: nameNode.text,
      kind,
      file,
      line: row + 1,
      column: col + 1,
      exported,
    });
    defPositions.add(defKey(nameNode.text, row, col));
  }

  function walk(node: import("web-tree-sitter").Node, inExport: boolean) {
    const t = node.type;
    const exportedHere = inExport;

    switch (t) {
      case "function_declaration":
      case "generator_function_declaration":
        recordDef(node.childForFieldName("name"), "function", exportedHere);
        break;
      case "class_declaration":
        recordDef(node.childForFieldName("name"), "class", exportedHere);
        break;
      case "interface_declaration":
        recordDef(node.childForFieldName("name"), "interface", exportedHere);
        break;
      case "type_alias_declaration":
        recordDef(node.childForFieldName("name"), "type", exportedHere);
        break;
      case "enum_declaration":
        recordDef(node.childForFieldName("name"), "enum", exportedHere);
        break;
      case "method_definition":
      case "method_signature":
        recordDef(node.childForFieldName("name"), "method", false);
        break;
      case "public_field_definition":
        recordDef(node.childForFieldName("name"), "field", false);
        break;
      case "variable_declarator":
        recordDef(node.childForFieldName("name"), "variable", exportedHere);
        break;
    }

    if (t === "identifier" || t === "type_identifier" || t === "property_identifier") {
      const row = node.startPosition.row;
      const col = node.startPosition.column;
      references.push({
        name: node.text,
        file,
        line: row + 1,
        column: col + 1,
        isDefinition: defPositions.has(defKey(node.text, row, col)),
      });
    }

    const childInExport = t === "export_statement" ? true : false;
    for (let i = 0; i < node.childCount; i++) {
      walk(node.child(i)!, childInExport);
    }
  }

  walk(rootNode, false);

  for (const ref of references) {
    if (defPositions.has(defKey(ref.name, ref.line - 1, ref.column - 1))) {
      ref.isDefinition = true;
    }
  }

  return { definitions, references };
}

async function indexFile(file: string): Promise<FileIndex | null> {
  const ext = extname(file);
  const langName = EXT_LANG[ext];
  if (!langName) return null;

  let s;
  try {
    s = await stat(file);
  } catch {
    fileIndex.delete(file);
    return null;
  }

  const cached = fileIndex.get(file);
  if (cached && cached.mtimeMs === s.mtimeMs) return cached;

  const source = await readFile(file, "utf-8");
  await ensureParser();
  const lang = await getLanguage(langName);
  const parser = new Parser();
  parser.setLanguage(lang);
  const tree = parser.parse(source);
  if (!tree) return null;

  const { definitions, references } = extractFromTree(tree.rootNode, file);
  const entry: FileIndex = { mtimeMs: s.mtimeMs, definitions, references };
  fileIndex.set(file, entry);
  return entry;
}

async function indexProject(root: string): Promise<void> {
  const files = await walkSourceFiles(root);
  const seen = new Set(files);
  for (const f of files) await indexFile(f);
  for (const indexed of fileIndex.keys()) {
    if (indexed.startsWith(root) && !seen.has(indexed)) fileIndex.delete(indexed);
  }
}

/**
 * Symbol tools — get_symbols, find_definition, find_references
 *
 * Tree-sitter–backed code awareness for TypeScript / TSX / JavaScript.
 *
 * Limitations (intentional, to keep the indexer simple):
 *   - Name-based, not scope-aware. Two `foo`s in unrelated scopes are
 *     indistinguishable.
 *   - TS/TSX/JS only.
 *   - Cached per file by mtime; the first call on a fresh project pays the
 *     full parse cost.
 */
export function registerSymbolTools(server: McpServer) {
  server.registerTool(
    "get_symbols",
    {
      description:
        "Outline of symbols defined in a single TypeScript/TSX/JavaScript file " +
        "(functions, classes, interfaces, types, enums, variables, methods, fields).",
      inputSchema: {
        path: z.string().describe("Absolute or relative path to a .ts/.tsx/.js/.jsx file"),
      },
    },
    async ({ path }) => {
      try {
        const file = resolve(path);
        const entry = await indexFile(file);
        if (!entry) {
          return {
            content: [{ type: "text", text: `Not a supported source file: ${file}` }],
            isError: true,
          };
        }
        if (!entry.definitions.length) {
          return { content: [{ type: "text", text: "(no symbols found)" }] };
        }
        const lines = entry.definitions.map(
          (d) =>
            `${d.line}:${d.column}\t${d.kind}\t${d.exported ? "export " : ""}${d.name}`,
        );
        return { content: [{ type: "text", text: lines.join("\n") }] };
      } catch (err: any) {
        return {
          content: [{ type: "text", text: `Error reading symbols: ${err.message}` }],
          isError: true,
        };
      }
    },
  );

  server.registerTool(
    "find_definition",
    {
      description:
        "Find where a symbol name is defined across the project (TS/TSX/JS). " +
        "Name-based, not scope-aware — same-named symbols in unrelated scopes all match.",
      inputSchema: {
        name: z.string().describe("Exact symbol name to look up"),
        root: z.string().optional().describe("Project root to search (defaults to cwd)"),
      },
    },
    async ({ name, root }) => {
      try {
        const projectRoot = resolve(root ?? process.cwd());
        await indexProject(projectRoot);
        const hits: Definition[] = [];
        for (const [file, entry] of fileIndex) {
          if (!file.startsWith(projectRoot)) continue;
          for (const d of entry.definitions) {
            if (d.name === name) hits.push(d);
          }
        }
        if (!hits.length) {
          return { content: [{ type: "text", text: `No definition found for '${name}'.` }] };
        }
        const out = hits.map(
          (d) =>
            `${d.file}:${d.line}:${d.column}\t${d.kind}${d.exported ? " (exported)" : ""}`,
        );
        return { content: [{ type: "text", text: out.join("\n") }] };
      } catch (err: any) {
        return {
          content: [{ type: "text", text: `Error finding definition: ${err.message}` }],
          isError: true,
        };
      }
    },
  );

  server.registerTool(
    "find_references",
    {
      description:
        "Find all references to a symbol name across the project (TS/TSX/JS). " +
        "Name-based, not scope-aware. Definition sites are included by default and flagged with [def].",
      inputSchema: {
        name: z.string().describe("Exact symbol name to look up"),
        root: z.string().optional().describe("Project root to search (defaults to cwd)"),
        includeDefinitions: z
          .boolean()
          .optional()
          .describe("If false, exclude definition sites from results (default: true)"),
      },
    },
    async ({ name, root, includeDefinitions }) => {
      try {
        const projectRoot = resolve(root ?? process.cwd());
        await indexProject(projectRoot);
        const includeDefs = includeDefinitions ?? true;
        const hits: Reference[] = [];
        for (const [file, entry] of fileIndex) {
          if (!file.startsWith(projectRoot)) continue;
          for (const r of entry.references) {
            if (r.name !== name) continue;
            if (!includeDefs && r.isDefinition) continue;
            hits.push(r);
          }
        }
        if (!hits.length) {
          return { content: [{ type: "text", text: `No references found for '${name}'.` }] };
        }
        const out = hits.map(
          (r) => `${r.file}:${r.line}:${r.column}${r.isDefinition ? "\t[def]" : ""}`,
        );
        return { content: [{ type: "text", text: out.join("\n") }] };
      } catch (err: any) {
        return {
          content: [{ type: "text", text: `Error finding references: ${err.message}` }],
          isError: true,
        };
      }
    },
  );
}
