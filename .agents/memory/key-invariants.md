---
name: key-invariants
description: Non-negotiable protocol rules — lexicographic sort, relative paths, signing, canonical serialization, reserved bucket, worker offloading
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
- **Sign content, not filenames**: hash binary file content; signatures verify the manifest's inner `content` block only (metadata + buckets + relays). See [[manifest-signing]].
- **Canonical serialization**: always `canonicalStringify` (sorts keys → stable bytes) before signing/writing manifests. See [[manifest-signing]].
- **Reserved bucket**: `mirror` is reserved for internal namespace discovery — never publish a user bucket named `mirror`. See [[mirror-vfs]].
- **Worker offloading**: heavy directory ingestion runs in `Bun.Worker` (`src/core/workers/`) for event-loop fairness. Don't move it back onto the main thread.

**Why:** cross-peer content integrity — every node must derive byte-identical hashes/signatures from the same input.
**How to apply:** when touching manifest/index/sort/path code, preserve these exactly; add a determinism test if changing serialization.
