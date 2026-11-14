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
  - "src/core/metrics.ts"
  - "src/cli/verify/**"
---

# Mirroring & VFS

Back to the [index](MEMORY.md).

**Mirroring/federation** (`src/core/mirror.ts`, `src/cli/mirror/`): pulls a remote domain's manifest + blobs. The peer can be the origin or any node that mirrors it: the manifest comes through the relay route and blobs from the location the peer announces in its `node.json` (`downloadBlob` fetches it first, required, cached per origin), which serves any hash in the pool (mirror chains) — see [[wire-protocol]]. Every downloaded blob (files and indices) is hash-verified before it enters the pool — see [[cas-storage]].

**Several peers** (`neus mirror -p a -p b`, tried in order; none → `neus://<domain>`, i.e. the domain itself over TLS; peer forms and `resolvePeerOrigin` in [[wire-protocol]]): the manifest comes from the first peer that answers with one that verifies (`fetchManifestFromPeers`, `src/cli/mirror/mirror.ts`); a connection, HTTP or verification error moves to the next, and if all fail every peer's error is shown. Blobs go through `downloadFromPeers` with a per-run `PeerList` (`src/core/mirror.ts`): a connection error or a hash mismatch marks the peer **dead for the rest of the run**, a plain HTTP error (peer lacks that blob) only skips it for that blob. Non-last peers get 2 attempts (`retriesFor`), the last one `downloadBlob`'s full 5 — otherwise an offline first peer costs ~6 s of backoff per blob. A partial `tmp/download-<hash>` left by a failed peer resumes from the next one by Range; the final hash check covers the whole file. `transfer --peer` still takes one peer. The `mirror` bucket name is **reserved** for internal namespace discovery — see [[key-invariants]].

**Rollback check** (`checkRollback`, `src/cli/mirror/mirror.ts`): after verification and before the subscription ledger or the manifest is written, the incoming manifest's signed `content.metadata.updated` is compared with the saved `mirror/<domain>/manifest.json`. Older → `Rollback detected` and exit 1 with nothing changed on disk, unless `--allow-rollback`; equal → "already up to date" and the sync runs (fills missing blobs); no saved copy or an unparsable date → no check. `updated`, not `timestamp`: the latter has 1-second resolution. The date is only as trustworthy as the signature — under `--skip-verify` a peer can fake it.

**Metrics** (`NEUS_METRICS=<file.csv>`, `src/core/metrics.ts`): `mirror` runs in the CLI process, outside the daemon's memory readings, so it measures itself. With the env set, `mirrorAction` starts a 100 ms heap/RSS sampler at its top and appends one row per run, `ok` at the end and `fail` before either `process.exit(1)` (identity resolution, or anything in the main `try`). Columns: `domain,status,duration_ms,peak_heap_bytes,peak_rss_bytes,blobs_synced,bytes_synced`; the header is written only when the file is new, so repeated runs share one file. `bytes_synced` sums the sizes of file blobs downloaded (index blobs excluded; `syncBucket` returns it as `bytes`). A failed write only warns. The sampler can miss a peak shorter than its interval; the container's `memory.peak` is the cross-check. Not tilde-expanded when set in `neus.conf`.

**Offline verify** (`neus verify <domain>`, `src/cli/verify/verify.ts`): re-hashes everything a saved manifest references with no network — no fetch, no DNS. Manifest: `mirror/<domain>/manifest.json`, else the node's own `<storage>/manifest.json` when its `domain` matches. The signature is re-checked only with `--key` (DNS would be network); a mismatch exits 1 **before** the walk, since the hashes come from that manifest. The walk is `syncBucket`'s queue without downloads: each index shard and file blob is checked for existence, then `calculateFileHash` (streams) vs `sanitizeHash(hash)`; a missing or corrupt shard is reported and its children skipped. Report: checked/ok/missing/corrupt counts, then one `<status> <hex> <path>` line per bad blob; exit 1 if any. No per-hash cache, so a blob referenced twice is hashed twice. A partial mirror (`mirror --at`) reports everything outside its subtree as missing — the subscription's `target_path` is not consulted.

**VFS** (`src/core/vfs.ts`): a symlink bridge giving zero-copy human-readable access to pool blobs. Layout:
```
~/neus/virtual/                       # local published content
~/neus/virtual/mirror/<domain>/<bucket>/<file> -> ../../../pool/sha256/ab/cd/ef...
~/neus/mirror/<domain>/virtual/       # per-mirror virtual view
```
A partial mirror (`mirror --at`) mounts its `target_path` directly: a directory target mounts that subtree (`resolvePathToHash`); a **file** target links just that blob at the target path (`linkBlob`) — a file has no index to load. `resolvePathToHash`/`resolvePathToEntry` only let the last path component be a file (middle components must be directories, else throw / null), since the next step would load it as an index. GC's `markHashesFromRoots` runs 16 index loads at a time and the folder TAR download in the gateway streams one file at a time with backpressure, both to bound memory.

Symlinks are **relative** into the pool (matches the relative-path invariant). Subscriptions tracked in `~/neus/SUBSCRIPTIONS` (`src/core/subscription.ts`).

Blob storage details in [[cas-storage]]; roots in [[ports-paths]].
