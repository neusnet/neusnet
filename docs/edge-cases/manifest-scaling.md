# Edge Case: The Monolithic Manifest & Recursive Sharding

## The Problem: The "JSON tax" at Scale
Initially, the `neusnet.manifest.json` was a monolithic file. While excellent for auditability and simplicity, this created a scalability "wall" when dealing with high-volume content sets (e.g., 50,000+ files).

### The Risks
1. **Memory Exhaustion (OOM)**: Parsing a massive JSON string to discover a single file can crash low-memory clients (IoT, mobile).
2. **Synchronous Blocking**: `JSON.parse` is a blocking operation. Large manifests freeze the daemon's event loop.
3. **Adversarial Bloat**: A malicious publisher could create a manifest with 500,000 "empty" entries to force peers into a resource-denial state.

---

## The Solution: Recursive Manifest Sharding (Implemented in Session 6)

Neusnet has transitioned to a **Merkle-Indexed Sharding** model. The root manifest no longer carries the full weight of the metadata.

### 1. The Root Manifest (Discovery)
The primary `neusnet.manifest.json` acts as a lightweight entry point.
- **Bucket Pointers**: Instead of including a full `files: []` array, it only includes an `indexHash` (e.g., `sha256:abcd...`).
- **Chain of Trust**: The root manifest's Ed25519 signature covers these hashes. If a sub-index shard is tampered with, the root signature becomes invalid.

### 2. The Bucket Index Shards (Lazy Loading)
Each bucket's file list is stored as an independent JSON blob in the Content-Addressed pool:
- **Storage**: JSON blobs are saved in the pool like any other file (e.g., `~/neus/pool/sha256/ab/cd/...`).
- **Retrieval**: The Smart Resolver (Daemon) only fetches and parses the specific "Bucket Index" when the user attempt to browse that virtual path.

### 3. Progressive Scalability
- **Root Level**: Keeps the index of buckets reachable and fast.
- **Shard Level**: offloads the "Heavy Lifting" of file metadata to the pool.

---

## Implementation Guardrails (v1.0-alpha)

Even with sharding, Neusnet enforces **Stability Thresholds** to ensure a "Good Citizen" node operation. These are implemented as warnings in `src/core/manifest.ts`:

1. **Bucket Granularity**: Recommended limit of **50,000 files per bucket**.
   - *Reason*: Shards larger than 50k entries (approx 10MB JSON) can cause parsing lag on lower-end devices.
2. **Domain Breadth**: Recommended limit of **50 buckets per domain**.
   - *Reason*: Keeps the root manifest lightweight for rapid "Discovery" and synchronization pings.
3. **Global Density**: Recommended limit of **500,000 total files** per signed domain.
   - *Reason*: Ensures the total "Metadata Footprint" remains professional and manageable for mirroring peers.

## Thesis Summary
> "Recursive Manifest Sharding transforms the Neusnet metadata layer into a Merkle Tree. By treating folder indices as content-addressed blobs, Neusnet achieves O(1) discovery speed and O(log N) resolution complexity, preserving the 'Sovereign Node' performance on consumer-grade hardware."
