# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Development
bun --hot src/cli/index.ts serve   # run daemon with hot reload
bun ./src/cli/index.ts <command>   # run any CLI command

# Build
bun build ./src/index.ts --target=bun --outdir ./dist
bun build ./src/cli/index.ts --compile --minify --sourcemap --target=bun-linux-x64 --outfile dist/neus

# Type check
bunx tsc --noEmit --downlevelIteration

# Tests
bun test                           # all tests
bun test test/feature/publish.test.ts  # single file

# Protocol codegen (after schema changes)
flatc --ts -o src/core/flatbuffers/ src/core/flatbuffers/schema/idx.fbs
```

## Architecture

Neusnet is a **domain-anchored, federated content distribution protocol** — decentralized file sharing using DNS identity, Ed25519 cryptographic signing, and HTTP transport.

### Module layout

- **`src/core/`** — Protocol primitives: CAS storage, Merkle-DAG manifests, Ed25519 keys, hashing, mirroring, VFS, GC, and config loading
- **`src/server/`** — Network layer: daemon on port 22123 (P2P node) and gateway on port 3000 (web UI for exploring content)
- **`src/cli/`** — Commander.js CLI entry point (`index.ts`) with subcommands: `init`, `publish`, `mirror`, `transfer`, `unpublish`, `gc`, `vfs`, `tree`, `resolve`, `export`, `serve`
- **`src/types/`** — Shared protocol types (Manifest, Bucket, IPC messages, errors, events)
- **`src/mcp/`** — Code-awareness MCP server using tree-sitter

### Data flow

```
CLI → Core (CAS + crypto) → Daemon (port 22123) → Storage pool (~/neus/pool/sha256/ab/cd/ef/...)
                                                  → VFS symlinks (~/neus/virtual/)
```

Storage root defaults to `~/neus/`; override with `NEUS_STORAGE`. Identity/keys live in `~/.neus/`.

### Key invariants

- **Lexicographic sort**: always use `<`/`>` operators, never `localeCompare`
- **Relative paths**: all virtual paths must be relative (no leading `/`)
- **Signing**: hash binary content, never filenames; signatures verify the `content` block
- **Canonical serialization**: use `canonicalStringify` for cross-platform signing consistency
- **Reserved bucket**: `mirror` is reserved for internal namespace discovery
- **Worker offloading**: heavy directory ingestion runs in `Bun.Worker` for event loop fairness

### TypeScript config — critical

`tsconfig.json` uses `include: ["src", "test"]` and `exclude: ["docker/volumes"]`. **Do not widen these.** Docker volumes contain sharded blobs; including them causes 4 GB+ TS Language Server memory consumption. See `TROUBLESHOOTING.md`.

## Development conventions

Branches: `{type}/session-{number}-{topic-slug}` (e.g., `feat/session-19-progress-bars`)  
Commits: `{type}({scope}): {description}` — scopes: `core`, `server`, `cli`, `docs`, `types`  
PRs: `Session {Number}: {Topic Title}`
