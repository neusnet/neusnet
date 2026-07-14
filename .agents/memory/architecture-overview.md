---
name: architecture-overview
description: What neusnet is, its three-layer module split, and the CLI→core→daemon→storage data flow
metadata:
  type: project
---

Neusnet is a **domain-anchored, federated content-distribution protocol**: decentralized file sharing using DNS identity (`_neusnet.example.com` TXT records), Ed25519 signing, content-addressed storage (SHA-256), and stateless HTTP/1.1 transport. Mission: decouple distribution from hosting cost and platform control.

Three layers:
- **`src/core/`** — protocol primitives: CAS storage, Merkle-DAG manifests, Ed25519 keys, hashing, mirroring, VFS, GC, config loading. See [[cas-storage]], [[manifest-signing]], [[mirror-vfs]].
- **`src/server/`** — network layer: `daemon` (P2P node, port 22123, mDNS discovery, block transfer) and `gateway` (web explorer + HTTP API, port 3000). See [[ports-paths]].
- **`src/cli/`** — commander.js entry (`src/cli/index.ts`) with subcommands: `init`, `publish`, `mirror`, `transfer`, `unpublish`, `gc`, `vfs`, `tree`, `resolve`, `export`, `serve`. Each subcommand lives in its own `src/cli/<cmd>/` dir. See [[dev-workflow]].

Also: `src/types/` (shared protocol types), `src/mcp/` (tree-sitter code-awareness MCP server).

Data flow: `CLI → Core (CAS + crypto) → Daemon (22123) → pool (~/neus/pool/sha256/ab/cd/ef/…) + VFS symlinks (~/neus/virtual/)`.

Deeper docs live in `docs/architecture/` (technical-spec, atomic-file-storage, mirror-storage, garbage-collector, encryption, port-strategy). Root `MANIFESTO.md`, `README.md`, `GEMINI.md` give the vision-level overview.
