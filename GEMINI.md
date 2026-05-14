# Neusnet: The Domain-Anchored Content Distribution Protocol

Neusnet is a federated, content-addressed distribution protocol that enables domain names to function as distributed filesystems. It combines DNS-based identity with Merkle-DAG integrity and stateless HTTP transport.

## Project Overview

- **Core Mission:** Decouple content distribution from hosting costs and centralized platform control.
- **Identity:** Anchored in DNS via TXT records (`_neusnet.example.com`).
- **Data Integrity:** All files are content-addressed (CAS) using SHA-256 and verified via signed manifests.
- **Transport:** Stateless HTTP/1.1 over a dedicated port (default: `22123`).
- **Storage:** A shared "pool" of blobs with a virtual filesystem (VFS) bridge using symbolic links.

## Architecture

The project is structured into three primary layers:

1.  **`src/core/` (Protocol Logic):**
    *   **CAS Storage:** Manages the sharded blob pool (`~/neus/pool/sha256/`).
    *   **Cryptography:** Ed25519 signing and verification (via `@noble/ed25519`).
    *   **Merkle-DAG:** Manifest generation, sharded bucket indexes, and deterministic serialization.
    *   **VFS:** Symbolic link bridge for zero-copy file access.
    *   **GC:** Garbage collection for orphaned blobs.
    *   **Config:** Multi-tier environment loading (`neus.conf`).

2.  **`src/server/` (Network Layer):**
    *   **Daemon:** Handles the P2P protocol, LAN discovery (mDNS), and block transfers.
    *   **Gateway:** Provides a web-based explorer and HTTP API for local interaction.

3.  **`src/cli/` (Interface):**
    *   Comprehensive CLI implemented with `commander.js`. Key commands: `init`, `publish`, `mirror`, `transfer`, `vfs`, `gc`.

## Building and Running

### Development Commands

```bash
# Start the daemon in hot-reload mode (Orchestrated)
bun run dev

# Run any CLI command directly
bun run neus <command> [options]

# Example: Initialize and publish
bun run neus init --domain mydomain.com
bun run neus publish ./my-content --bucket public
```

### Build & Utility Commands

```bash
# Run all tests
bun run test

# Type checking (critical for protocol integrity)
bun run check

# Generate FlatBuffers TypeScript code (after schema changes)
bun run gen:proto

# Build/Compile the CLI
bun run build    # Standard build
bun run compile  # Standalone binary compilation
```

## Development Conventions

### Key Invariants

- **Lexicographic Sorting:** Always use standard comparison operators (`<`, `>`) for path and manifest ordering to ensure deterministic Merkle roots. Never use `localeCompare`.
- **Relative Paths:** All virtual paths within buckets must be relative (no leading `/`).
- **Canonical Serialization:** Use `canonicalStringify` for all objects before signing to ensure cross-platform consistency.
- **Reserved Namespaces:** The `mirror` bucket name is reserved for internal protocol use.
- **Worker Safety:** High-latency operations (like directory ingestion) should be offloaded to `Bun.Worker`.

### Git Workflow

- **Branch Naming:** `{type}/session-{number}-{topic-slug}` (e.g., `feat/session-42-merkle-optimization`).
- **Commit Messages:** `{type}({scope}): {description}`.
    - **Scopes:** `core`, `server`, `cli`, `docs`, `types`.
- **Session Focus:** Each session should aim for a discrete, verifiable improvement or fix.

### TypeScript & Environment

- **TS Config:** The `docker/volumes` directory is explicitly excluded to prevent the TS Language Server from exhausting memory on sharded blobs. **Do not modify this exclusion.**
- **Storage Root:** Defaults to `~/neus/`. Can be overridden via `NEUS_STORAGE` env or `neus.conf`.
- **Identity:** Private keys and global settings live in `~/.neus/`.

## Data Layout

```text
~/neus/
├── pool/              # Content-addressed storage (sharded by SHA-256)
├── mirror/            # Manifests and indexes for remote domains
├── SUBSCRIPTIONS      # Local subscription tracking
└── virtual/           # User-facing symlink bridge
    └── mirror/
        └── domain.com/
            └── bucket/
                └── file.txt -> ../../../pool/sha256/ab/cd/ef...
```

## Further Reading

For deep dives into specific subsystems, refer to the following documentation:

- **[Technical Specification](./docs/architecture/technical-spec.md):** The primary protocol definition.
- **[CAS Storage](./docs/architecture/atomic-file-storage.md):** Details on the atomic content-addressed storage.
- **[Mirroring Strategy](./docs/architecture/mirror-storage.md):** How federation and mirroring work.
- **[Garbage Collection](./docs/architecture/garbage-collector.md):** The reclamation strategy for orphaned blobs.
- **[Encryption](./docs/architecture/encryption.md):** Sovereign privacy and encrypted bucket design.
- **[Port Strategy](./docs/architecture/port-strategy.md):** Rationale for the default port 22123.
