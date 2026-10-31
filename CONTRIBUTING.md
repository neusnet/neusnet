# Contributing to Neusnet

Neusnet is a protocol, not an app: two peers must produce byte-identical manifests, hashes
and signatures. Signed manifests are stored and replicated across peers, there is no central
server to patch, and peers running different versions still have to agree. A small careless
change can silently break content integrity for the whole network, and a bad change that
ships can't be fully recalled. Every PR is reviewed with that in mind.

The bar is the same for everyone and comes from what Neusnet is, not from who (or what)
wrote the change.

New here? Docs, tests and CLI output are the lower-risk places to start. Protocol code is
where we go slowly.

## Before you start

- **Open an issue first** for anything beyond a typo or a small, obvious fix. Wait for the
  maintainer to agree on the approach. Large unsolicited PRs get closed.
- **Protocol changes always need an issue first, however small.** That means anything that
  touches manifest structure, `canonicalStringify`, sort order, path handling, hashing or
  signing, the `.fbs` schema, wire endpoints, or the CAS/pool layout. A one-line change
  there is not a "small, obvious fix".
- Read the [protocol invariants](.agents/memory/key-invariants.md) and make sure your
  change keeps every one of them.

## Development

Runtime is [Bun](https://bun.sh), not Node.

```bash
bun install
bun test          # all tests
bun run check     # type check
bun run gen:proto # after editing src/core/flatbuffers/schema/idx.fbs
```

Both `bun test` and `bun run check` must pass. CI runs them on every PR.

## Pull requests

- **One concern per PR.** No drive-by refactors, reformatting or renames outside the scope.
- **Tests:** behavior changes come with a test that fails without the change.
- **Branches:** `{type}/{slug}`, e.g. `fix/absolute-manifest-paths`.
- **Commits:** `{type}: {description}`, e.g. `fix: reject manifests with absolute paths`.
  Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`. Keep it concise, one line if possible.
- **Title:** `{type}: {description}`, matching the branch. A workflow sets it from the branch
  name when you open the PR.
- **Description:** short and direct: the problem, what you changed, how you verified it. A
  few lines per section is enough; don't restate the diff.
- **Memory notes:** if your change makes a note in `.agents/memory/` wrong, update it in
  the same PR.
- **Template:** fill in the PR template in your own words.

## You own your PR

Whoever opens the PR is the author and is accountable for every line, however it was
written:

- **Understand it.** You must be able to explain any part of the diff without help from
  an agent or anyone else. The maintainer will ask.
- **Know what it can break.** For a protocol change (the list under *Before you start*),
  be able to say which invariant it touches, what happens to peers and manifests created
  before it, and why it stays byte-identical across platforms. For anything else, know what
  your change affects.
- **Verify it.** Run the tests, read the code and check it against the invariants.

## How review works

Review is as strict as the stakes:

- **Protocol code** (signing, serialization, sort order, paths, wire format, CAS layout):
  every line is checked against the invariants. Expect questions and slow merges.
- **Everything else** (docs, CLI output, test helpers): still reviewed, with a lighter
  touch. Style preferences are marked optional and don't need to be addressed to merge.

Optional comments start with `nit:`; anything else needs a response.

## AI-assisted contributions

Using agents to read, understand or write code is welcome. The rules above apply unchanged;
an agent doesn't lower the bar or move the accountability.

- **Check what agents get wrong here.** They often invent APIs, edit generated FlatBuffers
  code by hand and "fix" sort order with `localeCompare`.
- **Disclose it.** Say in the PR what the agent did and how you checked it.

PRs that look generated and unreviewed get closed without detailed review. Signs include
a description that doesn't match the diff, unrelated changes, invented APIs, and template
answers that restate the code instead of explaining it.

## Maintainer's discretion

This is a small project with one maintainer, and a protocol change takes careful review.
A PR that can't be reviewed with confidence, because the author can't explain it or its
effect on the network, may be closed without a long explanation. This isn't personal.
Repeated low-effort submissions may lead to being blocked from the repository.
