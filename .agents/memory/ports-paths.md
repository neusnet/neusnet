---
name: ports-paths
description: Default ports (22123 daemon, 23221 gateway) and storage/identity roots with their env overrides
metadata:
  type: reference
paths:
  - "src/core/config.ts"
  - "neus.conf.example"
  - "src/core/logger.ts"
---

# Ports & Paths

Back to the [index](MEMORY.md).

**Ports**
- `22123` — daemon / P2P node. Env `NEUS_PORT`.
- `23221` — gateway (web explorer + HTTP API). Env `NEUS_GATEWAY_PORT`.
- Bind address: env `NEUS_HOST` / `-H, --host` (default `127.0.0.1`; loopback only, so set `0.0.0.0` or a public address for other nodes to reach you).
- Blob location: env `NEUS_BLOBS_PATH` (default `/neus/sha256/{hash}`), announced in `node.json` — see [[wire-protocol]].
- Peer URLs default to `http://<peer>:22123` when no port given (`src/cli/mirror/mirror.ts`).

**Paths**
- **Storage root**: `~/neus/` — contains the node's own `manifest.json` (`MANIFEST_FILENAME`; mirrored copies at `mirror/<domain>/manifest.json`), `pool/`, `mirror/`, `virtual/`, `tmp/`, `SUBSCRIPTIONS`. Override via `NEUS_STORAGE` env or `neus.conf` (tilde is expanded). CLI `-s/--storage` flag defaults to `process.env.NEUS_STORAGE || "~/neus"`.
- **Logs**: `~/neus/logs/` (`<level>.log`, written by `src/core/logger.ts`). Override via `NEUS_LOG_PATH`; never relative to cwd, so running `neus` from a read-only dir (e.g. `C:\Windows\System32`) still logs. Docker sets `NEUS_LOG_PATH=/app/logs` to match the compose volume.
- **Metrics CSV**: unset by default; `NEUS_METRICS=<file>` makes `neus mirror` append one memory row per run — see [[mirror-vfs]].
- **Identity key**: `<storage root>/identity.key` (`src/core/utils/keys.ts`; priority: `--key` flag → `identity.key` in storage → env var). Created by `neus init`.
- **User config**: `~/.neus/neus.conf` — user-level config only, no keys. Distinct from the storage root; don't conflate `~/neus` (data + key) with `~/.neus` (config).

**Config precedence** (`src/core/config.ts`): project-local `.neus` (walks up from cwd to the first folder holding `.neus`, `neus.conf` or `neus.config`; the manifest is not a marker, since a bare `manifest.json` also marks unrelated projects) → user-level `~/.neus/neus.conf`. `NEUS_STORAGE` and `NEUS_LOG_PATH` values get tilde-expanded on load. Example config: `neus.conf.example`.

See [[cas-storage]] and [[mirror-vfs]] for what lives under these roots.
