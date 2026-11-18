---
name: dev-workflow
description: Bun-based dev/build/test commands, FlatBuffers codegen, and branch/commit/PR naming conventions
metadata:
  type: project
paths:
  - "package.json"
  - "src/core/flatbuffers/schema/**"
  - ".github/**"
---

# Dev Workflow

Back to the [index](MEMORY.md).

Runtime is **Bun** (not Node). No build step needed to run — execute TS directly.

**Commands**
- `bun --hot src/cli/index.ts serve` — daemon with hot reload (`bun run dev`)
- `bun ./src/cli/index.ts <command>` — any CLI command (`bun run neus <cmd>`)
- `bun test` — all tests; `bun test test/feature/publish.test.ts` — single file. Tests are colocated (`*.test.ts` next to source) and under `test/`.
- Tests that need scratch storage write it to `join(import.meta.dir, "..", "test-<name>")` → `test/test-<name>/` (gitignored by `test/test-*/`), never the repo root. Keep it absolute: on Windows, Bun's `rm(relativePath, { recursive: true })` threw `ENOENT` on a folder `existsSync` had just found. Cleanup can be skipped when a test fails, so leftovers stay inside the ignored folders.
- `bunx tsc --noEmit --downlevelIteration` — type check (`bun run check`). Needs `--downlevelIteration`.
- `bun build ./src/index.ts --target=bun --outdir ./dist` — build
- `bun run compile:linux` / `bun run compile:windows` — standalone binary (`dist/neus` / `dist/neus.exe`). The `Makefile` wraps them (`make linux`, `make windows`, `make` for both, `make clean` removes `dist/`); the bun flags live only in `package.json`. `neus serve` re-execs `process.execPath` for its child runtimes: `ManagedProcess` spawns exactly the args it is given, and `serve/orchestrator.ts` builds them, omitting `process.argv[1]` when `import.meta.path` is under `/$bunfs` (compiled; `serve` is never run on Windows, so no `~BUN` case there), so the binary needs no `bun` on PATH. Keep that decision out of `ManagedProcess`: tests pass it full args, and under `bun test` `process.argv[1]` is the test file. The ingest worker is passed as an extra entrypoint to both compile scripts (Bun only embeds workers that way) and is loaded from `./core/workers/ingest.worker.js` relative to the binary's URL (`src/core/ingest.ts`); a new worker needs the same entrypoint + path handling.
- `flatc --ts -o src/core/flatbuffers/ src/core/flatbuffers/schema/idx.fbs` — **regenerate FlatBuffers after any schema change** (`bun run gen:proto`). Generated code in `src/core/flatbuffers/neusnet/`; don't hand-edit it.
- `uv tool install graphifyy` (or `pip install graphifyy`) — optional one-time install of the `graphify` CLI. The graphify rules in `AGENTS.md` use it when present; agents without it search the code normally. No hooks depend on it.
- `graphify update .` — refresh `graphify-out/graph.json` after code changes (AST-only, no LLM cost). Versioned: `graph.json`, `GRAPH_REPORT.md`; the rest of `graphify-out/` is gitignored (`manifest.json` holds per-file mtimes, so it would churn on every rebuild).
- `/graphify . --update` — inside Claude Code (needs the graphify skill): re-extracts changed docs/images with an LLM pass (costs tokens) plus code. No CI check guards drift — refresh occasionally (e.g. before a release) and commit `graph.json` + `GRAPH_REPORT.md`. On a fresh clone there's no local manifest/cache, so the first run re-extracts everything.
- **Version**: `version` in `package.json` is the only source (`0.1.0`, no `v`). `NEUS_VERSION` in `src/core/constants.ts` re-exports it for `neus --version` and the gateway pages, which print `v${NEUS_VERSION}`; `bun --compile` inlines it into the binary. Release = bump it there, commit, tag `vX.Y.Z`. Docs don't name the current version. Not `SPEC_VERSION` (`"1.0"`): that's the protocol version on the wire.
- **Before commit**: `bun test` and `bunx tsc --noEmit --downlevelIteration` both green. After a `.fbs` edit, run `gen:proto` first — the typecheck fails on stale generated code.

**Conventions**
- Branch: `{type}/{slug}` (e.g. `feat/progress-bars`) — no session numbers
- Commit: `{type}: {desc}` — no scope, concise, one line preferred — no AI `Co-Authored-By` trailers (see `.agents/rules/commit.md`)
- PR description: technical, simple and clean — what, why, how verified
- PR title: `{type}: {description}` — branch `feat/progress-bars` → `feat: progress bars`. `.github/workflows/pr-title.yml` sets it on open unless the author already wrote a `type: …` title
- Contribution policy (issue-first, AI disclosure) lives in `CONTRIBUTING.md`; PR template in `.github/pull_request_template.md`.
- CI (`.github/workflows/ci.yml`) runs `bun run check` + `bun test` on PRs and pushes to `main`.

Key deps: `@noble/ed25519`, `commander`, `flatbuffers`. See [[architecture-overview]]. TS Language Server caveat in [[tsconfig-docker-gotcha]].
