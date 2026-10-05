---
name: cas-storage
description: Content-addressed pool layout, triple-sharded path resolution, and the tmp+rename atomic write pattern
metadata:
  type: reference
paths:
  - "src/core/storage.ts"
  - "src/core/utils/sharding.ts"
---

# CAS Storage

Back to the [index](MEMORY.md).

Content-addressed storage ("pool") in `src/core/storage.ts` + `src/core/utils/sharding.ts`.

**Path resolution** (`getPoolPath`): `<root>/pool/sha256/<h0..2>/<h2..4>/<h4..6>/<fullhex>` — triple 2-char sharding by the hex hash prefix. Always `sanitizeHash` (strip `sha256:` prefix) then `validateHash` (rejects path traversal) before building a path.

**Atomic writes**: write to `<root>/tmp/ingest-<uuid>`, `flush()` to OS buffer, then `moveIntoPool()` renames into the sharded pool path (atomic on same partition), falling back to `copyFile` + `unlink` when tmp and pool are on different partitions. Never write partial blobs directly into the pool.

**Remote blobs** (`downloadBlob`, `src/core/mirror.ts`) follow the same rule plus a hash check: download/resume into `<root>/tmp/download-<hex>` (named by hash so Range resume survives retries and runs), then `calculateFileHash` → `moveIntoPool` on match. A mismatch deletes the tmp file and throws immediately, without retrying — a lying peer would resend the same bytes. So a file at a pool path is always complete and verified, which is what the `existsSync` "already have it" checks in sync/transfer rely on.

`mkdir(..., { recursive: true })` is used liberally — it's idempotent and won't throw on existing dirs.

Related: hashes come from `src/core/hash.ts`; ingestion from `src/core/ingest.ts` (heavy dir work offloaded to workers — see [[key-invariants]]). Orphaned blobs reclaimed by GC (`src/core/gc.ts`). Roots and env in [[ports-paths]].
