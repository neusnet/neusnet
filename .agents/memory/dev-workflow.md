---
name: dev-workflow
description: Bun-based dev/build/test commands, FlatBuffers codegen, and branch/commit/PR naming conventions
metadata:
  type: project
paths:
  - "package.json"
  - "src/core/flatbuffers/schema/**"
---

# Dev Workflow

Back to the [index](MEMORY.md).

Runtime is **Bun** (not Node). No build step needed to run — execute TS directly.

**Commands**
- `bun --hot src/cli/index.ts serve` — daemon with hot reload (`bun run dev`)
- `bun ./src/cli/index.ts <command>` — any CLI command (`bun run neus <cmd>`)
- `bun test` — all tests; `bun test test/feature/publish.test.ts` — single file. Tests are colocated (`*.test.ts` next to source) and under `test/`.
- `bunx tsc --noEmit --downlevelIteration` — type check (`bun run check`). Needs `--downlevelIteration`.
- `bun build ./src/index.ts --target=bun --outdir ./dist` — build
- `bun build ./src/cli/index.ts --compile --minify --sourcemap --target=bun-linux-x64 --outfile dist/neus` — standalone binary
- `flatc --ts -o src/core/flatbuffers/ src/core/flatbuffers/schema/idx.fbs` — **regenerate FlatBuffers after any schema change** (`bun run gen:proto`). Generated code in `src/core/flatbuffers/neusnet/`; don't hand-edit it.
- **Before commit**: `bun test` and `bunx tsc --noEmit --downlevelIteration` both green. After a `.fbs` edit, run `gen:proto` first — the typecheck fails on stale generated code.

**Conventions**
- Branch: `{type}/session-{number}-{topic-slug}` (e.g. `feat/session-19-progress-bars`)
- Commit: `{type}({scope}): {desc}` — scopes: `core`, `server`, `cli`, `docs`, `types`
- PR title: `Session {Number}: {Topic Title}`

Key deps: `@noble/ed25519`, `commander`, `flatbuffers`, `zod`, `bonjour-service` (mDNS), `web-tree-sitter` (MCP). See [[architecture-overview]]. TS Language Server caveat in [[tsconfig-docker-gotcha]].
