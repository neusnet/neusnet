# Architecture: Recursive Manifest Indexing (Merkle-JSON)

## The Philosophy: Metadata is Data
In Neusnet, the notion that a "Protocol" should be a separate database layer on top of files is rejected. Instead, the principle that **Metadata is also a Blob** is embraced. By treating manifests and bucket indices as immutable, content-addressed files, Neusnet is transformed into a recursive Merkle-Tree structure.

---

## 1. The Hierarchy of Sovereignty

Neusnet metadata is organized into three distinct layers of discovery:

### Level 1: The Identity Beacon (`neusnet.manifest.json`)
This is the "Root." It is the only file that lives at a static, human-readable path.
- **Role**: Discovery & Trust.
- **Contents**: Domain name, Ownership Signature, and a list of **Bucket Pointers**.
- **The Pointer**: A bucket no longer contains a list of files. It contains a `indexHash` pointing into the content-addressed pool.

### Level 2: The Bucket Index (The Shard)
A JSON file stored deep within the content-addressed `pool/`.
- **Role**: Deep Exploration.
- **Contents**: A flat list of `FileMetadata` (path, hash, size, mimeType) for that specific bucket.
- **Performance**: Clients only fetch and parse a specific `Bucket Index` when the user actively navigates into that namespace.

### Level 3: The Content Blobs
The raw data (images, videos, text).
- **Role**: Final Utility.
- **Storage**: Standard 3-level sharded pool (`/pool/sha256/ab/cd/ef/...`).

---

## 2. Advantages of Recursive Indexing

### A. Infinite Scalability
Because the `neusnet.manifest.json` only tracks **Bucket Hashes** rather than **File Lists**, it remains small regardless of the total file count. A domain with 1,000,000 files across 100 buckets will have a root manifest no larger than 20KB.

### B. Efficient Differential Mirroring
When a mirror (guest) synchronizes with an origin node, it compares hashes.
- If `root_manifest.json` hash is different, download it.
- If `bucket_music` hash is the same, **do nothing**. Ignore the entire music library for this sync.
- If `bucket_photos` hash is different, only download the new `bucket_photos.json` and the specific missing blobs.

### C. Atomic Integrity (The Merkle Chain)
Since the Root Manifest signs the Bucket Hashes, and the Bucket Hashes represent the File Lists, it is mathematically impossible to change a single byte in a single file without breaking the Root Signature. The "Chain of Trust" is unbroken from the Domain Name down to the last bit of data.

---

## 3. Comparison with Legacy Systems

| Feature | Monolithic JSON (v1.0) | Recursive Indexing (Neusnet v2.0) | Git / IPFS |
| :--- | :--- | :--- | :--- |
| **Max Scale** | ~20k files | **Unlimited** | Unlimited |
| **RAM Usage** | Heavy (Full Parse) | **Extremely Light** | Light |
| **Integrity** | Signed Manifest | **Merkle-Chain** | Merkle-DAG |
| **Auditability** | High (One File) | **High (JSON Blobs)** | Low (Binary Blobs) |

## Thesis Summary
> "By sharding metadata into the pool, the Neusnet protocol is as durable as the storage it manages. A single point of failure (the monolithic JSON) is traded for a recursive web of trust that remains high-performance even when managing petabytes of content."
