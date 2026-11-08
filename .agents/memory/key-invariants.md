---
name: key-invariants
description: Non-negotiable protocol rules — lexicographic sort, relative paths, signing, canonical serialization, reserved bucket, worker offloading, DNS as identity but never a gate
metadata:
  type: feedback
paths:
  - "src/core/utils/paths.ts"
  - "src/core/workers/**"
---

# Key Invariants

Back to the [index](MEMORY.md).

Protocol determinism depends on these. Breaking any one silently corrupts Merkle roots / signatures across peers.

- **Lexicographic sort**: use `<`/`>` operators, **never `localeCompare`**. Locale-dependent ordering breaks cross-platform Merkle roots. Helper: `compareProtocolStrings` in `src/core/utils/paths.ts`.
- **Relative virtual paths**: all bucket/VFS paths are relative — no leading `/`. See [[mirror-vfs]].
- **`/` separators in protocol paths**: build virtual/bucket paths with `joinProtocolPaths`, never `node:path` `join` — on Windows `join` emits `\`, which breaks prefix matches such as partial-sync filtering in `syncBucket`. For an OS filesystem path, take the name with `basename()`, not `split("/")`.
- **Sign content, not filenames**: hash binary file content; signatures verify the manifest's inner `content` block only (metadata + buckets + relays). See [[manifest-signing]].
- **Canonical serialization**: always `canonicalStringify` (sorts keys → stable bytes) before signing/writing manifests. See [[manifest-signing]].
- **Reserved bucket**: `mirror` is reserved for internal namespace discovery — never publish a user bucket named `mirror`. See [[mirror-vfs]].
- **Worker offloading**: heavy directory ingestion runs in `Bun.Worker` (`src/core/workers/`) for event-loop fairness. Don't move it back onto the main thread.
- **DNS is identity and verification, never a gate** (maintainer's core principle; spec § Identity & Verification → Core Principle): a domain's `_neusnet` TXT record is the only identity. A node **without a domain must still run, publish, serve and be mirrored**; its content is simply unverified (peers opt in with `--skip-verify` / `--key`). Never make the daemon, publish or serving depend on a domain or on DNS resolving. No key-derived identity: a domain-less node has none. With no domain set, `publish` / `unpublish` fall back to `localhost` and warn (`resolveIdentity`, `FALLBACK_DOMAIN`, `src/core/utils/id.ts`).

**Why:** cross-peer content integrity — every node must derive byte-identical hashes/signatures from the same input.
**How to apply:** when touching manifest/index/sort/path code, preserve these exactly; add a determinism test if changing serialization.
