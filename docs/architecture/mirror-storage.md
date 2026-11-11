# Mirror Storage Architecture: Unified Pool with Domain Segmentation

This document outlines the decision to use a unified content-addressable pool while maintaining logical segmentation for manifests and virtual filesystems.

---

## 1. The Global Deduplication Strategy

Neusnet uses a **Unified Pool** model. All binary blobs, whether published locally (Origin) or mirrored from the network (Guests), are stored in a single content-addressed warehouse.

### Physical Path Map
```bash
~/neus/
├── pool/                        # GLOBAL UNIFIED POOL
│   └── sha256/                  # Deduplicated blobs (Origin + Mirrors)
│       └── ab/cd/ef/...         # Sharded by hash
│
├── manifest.json                # Your local manifest
├── subscriptions.json           # THE LEDGER (Intent: What you follow)
├── virtual/                     # Your local virtual filesystem (State)
│
└── mirror/                      # MIRROR SEGMENTATION
    └── mirrored.example/        # Logical isolation for Guest Domains
        ├── manifest.json         # Cached manifest (State)
        └── virtual/              # Guest virtual filesystem (State)
```

---

## 2. Intent vs. State: The Subscription Ledger

Neusnet draws a sharp distinction between why a file exists (Intent) and where it is currently mapped (State).

### The Subscription Ledger (`subscriptions.json`)
This file is the **Source of Truth for Intent**. It records the user’s deliberate choices to follow a domain.
- **Deterministic Storage**: The ledger is saved using `canonicalStringify`, ensuring the JSON is bit-perfect and sorted by domain key. This prevents "git noise" and ensures consistency across nodes.
- **Persistent Metadata**: Stores `lastChecked` timestamps and bucket-specific policies.
- **System Stability**: If the virtual filesystem is deleted or corrupted, the ledger allows the daemon to automatically rebuild the state.

### The Virtual Filesystem (`virtual/`)
This is the **Derived State**. It represents the current projection of a manifest onto the user’s machine.
- **Post-Sync Projection**: The VFS bridge is built or updated ONLY after a successful synchronization. This prevents broken symlinks during partial downloads.
- **Transient**: Can be wiped and rebuilt at any time based on the ledger and manifests.
- **Access Point**: The primary way users and applications interact with the content.

---

## 3. The Synchronization Lifecycle (Fetch-Verify-Crawl)

The `mirror` engine follows a strict protocol to ensure data integrity and host security.

1. **Fetch & Verify**: The remote manifest is fetched and its signature verified against the domain's Public Key (pinned or DNS-resolved).
2. **Deterministic Update**: The `subscriptions.json` ledger is updated with the new sync intent.
3. **Recursive Crawl (Merkle-DAG)**: The engine crawls the sharded index nodes (`BucketIndex`).
   - If an index node (folder) is missing, it is downloaded.
   - The engine recurses into subdirectories discovered in the index.
4. **Unified Pool Sync (Bits)**: For every leaf node (file), the engine checks the `Global Pool`.
   - If the hash exists, no transfer occurs (**Deduplication**).
   - If missing, the blob is downloaded and sharded into the pool.
5. **Atomic VFS Rebuild**: Once all "bits" are in the pool, the `buildVfsBridge` engine recreates the symlink tree in the mirror segment.

---

## 4. Terminology

| Component | Path | Function |
| :--- | :--- | :--- |
| **Global Pool** | `~/neus/pool/` | **Maximum Efficiency**. The source of truth for all binary data. |
| **Subscription Ledger** | `~/neus/subscriptions.json` | **User Intent**. Deterministic master list of followed domains. |
| **Mirror Segment** | `~/neus/mirror/<domain>/` | **Domain State**. Holds cached manifest and recursive virtual view. |

---

## 5. Technical Rationale: Why Unified?

### A. Bit-Efficiency (Deduplication)
Neusnet prioritizes storage and bandwidth efficiency. If multiple domains mirror the same large dataset or library, it is stored exactly once. This enables fast "cross-domain" synchronization—if you already have a file from Domain A, joining Domain B (which uses the same file) requires zero additional downloads.

### B. Garbage Collection via VFS
Garbage collection is performed by scanning all virtual filesystems (local and mirrored) for "Live References" (symlink targets). Any blob in `~/pool` not referenced by at least one VFS entry is considered an **Orphan** and can be safely reclaimed.

### C. Forensic Transparency
While the pool is shared, the **Mirror Segment** provides a clear audit trail. An operator can delete `~/neus/mirror/domain/` to "unfollow" a site (after removing it from the ledger), and the subsequent GC run will clean up any blobs that were unique to that domain.

---

## 6. The "Orphan Ledger" Concept

When a domain is removed, its blobs remain in the pool until a `neus gc` run. This allows for:
- **Safety**: No accidentally breaking Domain B by deleting Domain A.
- **Operator Control**: Users can choose to "Adopt" an orphan file even after the source domain is gone (not built yet).

---

## 7. Summary

Neusnet balances **Content-Addressable Efficiency** with **Domain-Based Organization**. By separating **Intent** (Ledger) from **State** (VFS) and merging **Data** (Pool), the protocol remains predictable, scalable, and easy to audit. 🛡️⚡
