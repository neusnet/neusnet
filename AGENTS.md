# Neusnet — agent guide

Guidance for code agents working in this repo. Depth lives in the memory graph at
`.agents/memory/` (start at `.agents/memory/MEMORY.md`) — this file is the entry point;
open the linked node before working in an unfamiliar subsystem.

## Working with a contributor

The person you're helping must own and understand this change — upstream rejects PRs the
author can't explain (see `CONTRIBUTING.md`).

- Before writing code, make sure they understand the problem and the invariants it
  touches; point them to the memory note.
- Prefer explaining and proposing over writing large diffs. Keep changes small and on
  scope — no drive-by refactors.
- Never push or open PRs on your own.
- Before they open a PR, help them fill in the template in their own words — don't write
  the answers for them.

## What this is

Neusnet is a **domain-anchored, federated content-distribution protocol**: decentralized
file sharing via DNS identity, Ed25519 signing, SHA-256 content-addressed storage, and
stateless HTTP/1.1 transport. Runtime is **Bun**, not Node.

Three layers — `src/core/` (protocol primitives), `src/server/` (daemon 22123 + gateway
23221), `src/cli/` (commander.js entry `src/cli/index.ts`). Also `src/types/`.
Full map: `.agents/memory/architecture-overview.md`.

## Commands

```bash
# Development
bun --hot src/cli/index.ts serve       # daemon with hot reload
bun ./src/cli/index.ts <command>       # any CLI command

# Type check  (--downlevelIteration is required)
bunx tsc --noEmit --downlevelIteration

# Tests  (colocated *.test.ts + test/)
bun test
bun test test/feature/publish_action.test.ts  # single file

# Build
bun build ./src/index.ts --target=bun --outdir ./dist
bun build ./src/cli/index.ts --compile --minify --sourcemap --target=bun-linux-x64 --outfile dist/neus

# Protocol codegen — REQUIRED after editing the .fbs schema
flatc --ts -o src/core/flatbuffers/ src/core/flatbuffers/schema/idx.fbs
```

More: `.agents/memory/dev-workflow.md`.

## Critical invariants — never break these

These keep Merkle roots and signatures byte-identical across peers. Breaking one silently
corrupts content integrity network-wide. Details: `.agents/memory/key-invariants.md`.

- **Lexicographic sort**: use `<`/`>`, **never `localeCompare`**. Helper: `compareProtocolStrings`.
- **Relative paths**: all virtual/bucket paths are relative — no leading `/`.
- **Sign content, not filenames**: hash binary content; signatures verify the manifest's
  inner `content` block only. Always `canonicalStringify` before signing/writing.
  (`.agents/memory/manifest-signing.md`)
- **Reserved bucket**: `mirror` is reserved for internal namespace discovery.
- **Worker offloading**: heavy directory ingestion runs in `Bun.Worker` — keep it off the main thread.
- **Atomic writes**: blobs land via tmp→`rename()` into the sharded pool, never written in place.
  (`.agents/memory/cas-storage.md`)

Core principle (not about bytes, just as binding): **DNS is identity and verification, never a
gate.** A node without a domain must still run, publish, serve and be mirrored — its content is
just unverified. Never make anything depend on having a domain or on DNS resolving.
(`docs/architecture/technical-spec.md` § Core Principle, `.agents/memory/key-invariants.md`)

## Do NOT widen tsconfig

`tsconfig.json` uses `include: ["src", "test"]` and excludes `docker`. **Do not widen these.**
`docker/volumes/` holds thousands of sharded blobs; including them balloons the TS Language
Server past 4 GB and freezes the IDE. See `TROUBLESHOOTING.md` and
`.agents/memory/tsconfig-docker-gotcha.md`.

## Ports & paths

- `22123` daemon / `23221` gateway (env `NEUS_PORT` / `NEUS_GATEWAY_PORT`).
- Storage root `~/neus/` (data: `pool/`, `mirror/`, `virtual/`, plus `identity.key`), override `NEUS_STORAGE`.
- User-level config `~/.neus/neus.conf` — distinct from the storage root; don't conflate them.

Details: `.agents/memory/ports-paths.md`. Wire endpoints: `.agents/memory/wire-protocol.md`.

## Conventions

- Branch: `{type}/{slug}` (e.g. `feat/progress-bars`)
- Commit: `{type}: {description}` — no scope, concise, one line preferred (e.g. `fix: reject absolute manifest paths`)
- PR description: technical, simple and clean — what, why, how verified
- PR title: `{type}: {description}` — the branch name with `/` → `: ` (set by `.github/workflows/pr-title.yml`)

## Memory graph

Keep `.agents/memory/` current. When you learn something non-obvious about a subsystem,
add or update the relevant node and its `MEMORY.md` index line rather than letting it rot
in a commit message.

Notes and rules under `.agents/` are written in English (`en`).

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Optional: these rules apply only when the `graphify` CLI is installed (`graphify --version` succeeds).
Without it, search the code normally — don't try to install it.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
