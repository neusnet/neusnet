# Neusnet: Live Manifest Reloading (The Desync Edge Case)

## The Problem
During development, a "Desync" occurs when a user runs the `publish` command while the `serve` daemon is already running.
- **Symptom**: The daemon's in-memory `metaMap` (hash -> metadata) remains stale, even though the `neusnet.manifest.json` on disk has been updated.
- **Result**: Browsers receive correct binary bits (synced via disk) but incorrect metadata (e.g., MIME type default "application/octet-stream" and filename "download").

---

## 1. Current v1.0 Strategy: Restart on Publish
To maintain simplicity and reduce filesystem overhead, the current daemon loads the manifest only once at startup.
- **Pros**: Zero overhead during request handling; predictable memory state.
- **Cons**: Requires manual restart of the `serve` command after every `publish`.

---

## 2. Theoretical Solution: File Watching (Watcher)
Implement a background task using `fs.watch()` or Bun's native watching capabilities to monitor `neusnet.json`.

### Challenges:
- **Write Locking**: Reading the manifest while it is being partially written by the `publish` command could lead to JSON parsing errors or logical corruption.
- **Atomic Signing**: The daemon should only reload if the new manifest has a **valid signature**. Reloading an invalid/partial manifest compromises the daemon's authority.

---

## 3. Protocol Refinement (The "Sophisticated" Path)
In a high-production environment, the daemon should implement **Lazy Reloading**:
1. When a requested hash is missing from the `metaMap`, the daemon performs a one-time "Check for Manifest Update."
2. If the file on disk is newer than the in-memory version, it re-parses and validates it.
3. This ensures that the daemon is always eventually consistent without the need for a constant file watcher.

---

## Summary for Thesis Defense
> "While live-reloading improves developer ergonomics, the protocol prioritizes **Cryptographic Authority**. A daemon must never serve metadata from an unsigned or tampered manifest. The decision to require a restart in v1.0-alpha is a safety guardrail, ensuring that only fully signed and finalized manifests are used to populate the server's authoritative lookup table."
