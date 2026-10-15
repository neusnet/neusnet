# Contributing to Neusnet

Neusnet is a protocol: two peers must produce byte-identical manifests, hashes and
signatures. A small careless change can silently break content integrity for everyone.
Contributions are welcome, but they are reviewed with that in mind.

## Before you start

- **Open an issue first** for anything beyond a typo or a small, obvious fix. Wait for the
  maintainer to agree on the approach. Large unsolicited PRs get closed.
- Read [`AGENTS.md`](AGENTS.md), especially **Critical invariants**, and the memory note in
  [`.agents/memory/`](.agents/memory/MEMORY.md) that covers the area you're changing.
  These are written for agents, but they're the best map of the codebase for humans too.

## Development

Runtime is [Bun](https://bun.sh), not Node.

```bash
bun install
bun test          # all tests
bun run check     # type check
bun run gen:proto # after editing src/core/flatbuffers/schema/idx.fbs
```

Both `bun test` and `bun run check` must pass. CI runs them on every PR.

The repo versions a [graphify](https://github.com/safishamsi/graphify) knowledge graph in
`graphify-out/` that coding agents query before searching the code. It's optional — nothing
in the build, tests or CI needs it. To use it, install the CLI once:

```bash
uv tool install graphifyy  # or: pip install graphifyy
graphify update .          # after code changes: refresh graph.json (AST-only, no LLM cost)
```

Doc and image changes need an LLM pass. Run `/graphify . --update` inside Claude Code (requires
the graphify skill; costs tokens), then commit `graphify-out/graph.json` and `GRAPH_REPORT.md`.
Nothing enforces freshness, so a slightly stale graph is expected.

## Pull requests

- **One concern per PR.** No drive-by refactors, reformatting or renames outside the scope.
- **Tests:** behavior changes come with a test that fails without the change.
- **Branches:** `{type}/{slug}`, e.g. `fix/absolute-manifest-paths`.
- **Commits:** `{type}: {description}`, e.g. `fix: reject manifests with absolute paths`.
  Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`. Keep it concise, one line if possible.
- **Title:** `{type}: {description}`, matching the branch. A workflow sets it from the branch
  name when you open the PR.
- **Description:** technical, simple and clean. Say what changed, why, and how you verified it.
- **Memory notes:** if your change makes a note in `.agents/memory/` wrong, update it in
  the same PR.
- **Template:** fill in the PR template in your own words.

## AI-assisted contributions

Using agents to read, understand or write code is fine. You are still the author, and
you're accountable for every line:

- **Understand it.** You must be able to explain any part of the diff without the agent.
  Reviewers will ask.
- **Verify it.** Run the tests, read the generated code and check it against the invariants.
  Agents often invent APIs, edit generated FlatBuffers code by hand and "fix" sort order
  with `localeCompare`.
- **Disclose it.** Say in the PR what the agent did and how you checked it.

PRs that look generated and unreviewed get closed without detailed review. Signs include
a description that doesn't match the diff, unrelated changes, invented APIs, and template
answers that restate the code instead of explaining it.

## Maintainer's discretion

This is a small project with one maintainer. PRs may be closed without long explanations,
and repeated low-effort submissions may lead to being blocked from the repository.
