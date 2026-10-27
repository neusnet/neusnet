---
name: mirror-vfs
description: Federation via the reserved mirror bucket and the VFS symlink bridge layout under ~/neus/virtual
metadata:
  type: reference
paths:
  - "src/core/mirror.ts"
  - "src/core/vfs.ts"
  - "src/core/subscription.ts"
  - "src/cli/mirror/**"
---

# Mirroring & VFS

Back to the [index](MEMORY.md).

**Mirroring/federation** (`src/core/mirror.ts`, `src/cli/mirror/`): pulls a remote domain's manifest + blobs. The peer can be the origin or any node that mirrors it: the manifest comes through the relay route and blobs through the blob route, which serves any hash in the pool (mirror chains) — see [[wire-protocol]]. Every downloaded blob (files and indices) is hash-verified before it enters the pool — see [[cas-storage]]. The `mirror` bucket name is **reserved** for internal namespace discovery — see [[key-invariants]].

**VFS** (`src/core/vfs.ts`): a symlink bridge giving zero-copy human-readable access to pool blobs. Layout:
```
~/neus/virtual/                       # local published content
~/neus/virtual/mirror/<domain>/<bucket>/<file> -> ../../../pool/sha256/ab/cd/ef...
~/neus/mirror/<domain>/virtual/       # per-mirror virtual view
```
Symlinks are **relative** into the pool (matches the relative-path invariant). Subscriptions tracked in `~/neus/SUBSCRIPTIONS` (`src/core/subscription.ts`).

Blob storage details in [[cas-storage]]; roots in [[ports-paths]].
