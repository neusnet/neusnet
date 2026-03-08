# Architecture: Garbage Collector

## Introduction
In the Content-Addressable Storage (CAS) model employed by Neusnet, physical data persistence is decoupled from logical directory structures. As content is unpublished or mirrored domains are removed, the physical storage pool may contain "orphaned" blobs—shards that are no longer referenced by any active manifest. The Garbage Collector (GC) is the subsystem responsible for identifying and reclaiming this space.

## Design Philosophy: User Sovereignty
The Neusnet GC follows the principle of **User Sovereignty**. Unlike traditional systems where deletion is automated and instantaneous, Neusnet ensures that the node operator retains absolute control over their local disk. Deletion by a remote publisher only triggers an "Unpublishing" state; physical removal from the local pool requires an explicit, conscious action by the node operator.

## Technical Mechanism: Mark-and-Sweep
The Garbage Collector utilizes a standard Mark-and-Sweep algorithm to ensure protocol integrity.

### 🔍 Understanding the Ledger: "Protocol Ghosts"
Users may find small JSON blobs in their `orphans.json` (e.g., `{"bucket_id":"documents", ...}`).

In an immutable Merkle-DAG, these are **Stale Structural Nodes**. Whenever you update a bucket, the old Directory Index hash becomes unreferenced even if the actual files remain. These "Protocol Ghosts" are perfectly safe to prune; they are simply the immutable footprints of previous bucket states.

### 🛡️ Safety Enforcement: State Parity Sensing
GC will **abort** if it cannot verify the complete Merkle-DAG for a domain.

### 1. The Mark Phase (State Discovery)
The system performs a recursive traversal of the Merkle-DAG starting from all established "Live Roots." These include:
- The local domain manifest.
- All manifests from subscribed/mirrored domains.
- The subscription ledger (to identify pending or partial mirrors).

Every hash encountered during this traversal—representing both content files and directory indices—is added to a **Live Set**. If a branch of the Merkle-DAG is unresolved (e.g., during an active sync), the traversal down that specific path is safely terminated to prevent false-orphan detection.

### 2. The Sweep Phase (Reconciliation)
The system performs a deep crawl of the sharded physical storage pool (`pool/sha256/??/??/??/*`). Each file on disk is checked against the Live Set:
- **Referenced**: The file remains in the pool.
- **Unreferenced (Orphan)**: The file is flagged for reclamation.

## Operational Modes: Ledger-Centric Workflow
To ensure high performance across massive storage pools (multi-petabyte scale), the GC utilizes a **Ledger-Centric** model. This decouples discovery from execution.

| Mode | Destruction | Performance | Description |
| :--- | :--- | :--- | :--- |
| **Audit** | None | O(N) Crawl | Performs a full scan of the pool. Generates the `orphans.json` ledger. |
| **Trust** | None | O(1) Ledger | Performs zero lookups; trusts the existing ledger as-is for instant reporting. |
| **Dry Run** | None | O(Orphans) | Simulates potential gains by reading the existing ledger and re-verifying against the Live Set. |
| **Prune** | Physical | O(Orphans) | Permanently deletes hashes listed in the ledger and cleans empty shards. |

### 🚀 Proactive Candidate Seeding
To maintain high responsiveness without requiring frequent full-pool crawls, Neusnet employs **Proactive Seeding**.

- When a directory is **Unpublished**, the system walks the detached Merkle branch and registers all orphaned hashes (and their friendly names) as "Candidates" in the ledger.
- When a domain is **Unmirrored**, its entire manifest structure is similarly converted into "Candidates."

Running `neus gc --trust` will then perform an **Instant Reconciliation** based purely on these candidates and existing orphans, skipping the Merkle-DAG discovery phase entirely.

### 🛡️ Safety Enforcement: State Parity Sensing
The GC is protected by two layers of safety to prevent "The Destructive Reaper" effect:

1.  **Merkle Blind Spot Protection**: The system will **abort** the Audit phase if it cannot verify a complete Merkle-DAG (e.g., missing Directory Indices). This prevents deleting valid files during an incomplete sync.
2.  **Timestamp Validation (TOCTOU Protection)**: Before performing a **Dry Run** or **Prune**, the system verifies that no manifests have been updated since the ledger was generated. If a manifest is newer than the ledger, the GC aborts to prevent the deletion of "Resurrected" hashes.

## Integrity and Safety Guardrails
- **Manual Triggering Only**: Ensures the operator is the orchestrator of data reclamation.
- **Ledger Transparency**: Users can manually edit `orphans.json` to "whitelist" specific files from deletion.
- **Atomic Shard Validation**: Shards are reclaimed only if they are unreferenced across *all* domains (local and mirrored).
- **Empty Directory Hygiene**: Performs recursive, bottom-up cleanup of the `ab/cd/ef` shard structure to maintain OS-level Inode efficiency.
