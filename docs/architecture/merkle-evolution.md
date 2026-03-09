# Architecture: Evolution of Indexing (Merkle-DAG)

## The Philosophy: Metadata is a Blob
In Neusnet, we reject the notion that a "Protocol" should be a separate database layer on top of files. Instead, we embrace the principle that **Metadata is also a Blob**. By treating manifests and bucket indices as immutable, content-addressed files, Neusnet transforms into a recursive Merkle-Tree structure.

---

## 1. Historical Context: Monolithic JSON (v1.0-alpha Legacy)
In the earliest iterations of the protocol, Neusnet used a **Flat Indexing** strategy. All file metadata for a domain was stored in a single `neusnet.manifest.json`.

**The Scale Bottleneck:**
- **Memory Exhaustion**: Loading 100,000+ tiny files required parsing a 30MB+ JSON payload into RAM.
- **Latency**: Parsing JSON is a blocking operation, causing UI freezes on gateway nodes.
- **Dud-Updates**: Changing a single byte in a single file forced a complete re-write of the manifest.

---

## 2. The Solution: Binary Merkle-DAG (v1.0-alpha Session 18)
To achieve "Infinite Scalability," Neusnet transitioned to a **Binary Merkle-DAG** architecture (Session 18).

### Structural Transformation
Each directory is no longer a text list in a manifest, but its own **content-addressed binary blob** (Shard) in the pool.

- **Root Manifest**: Contains only the signed "Identity Beacon" and pointers (hashes) to the top-level Buckets.
- **Bucket/Directory Index**: A binary FlatBuffer containing files and **hashes of child directories**.

### Bottom-Up Integrity
The ingestion process recursively hashes the filesystem from the leaves to the root. The final Root Hash represents the state of the entire domain. If a single bit in a file 5 levels deep changes, the hash of its parent shard changes, propagating all the way to the signed Root.

---

## 3. Technical Advantages

| Feature | Monolithic JSON (Legacy) | Binary Merkle-DAG (Current) |
| :--- | :--- | :--- |
| **Max Scale** | ~20k files | **Unlimited (PB-scale)** |
| **I/O Pattern** | Linear Read (Full Manifest) | **O(1) Specific Shard Fetch** |
| **RAM Usage** | Heavy (Full Parse) | **Extremely Light (Zero-Copy)** |
| **Sync Speed** | Full Manifest Download | **Delta Sync (Hash Comparison)** |
| **Format** | Textual (JSON) | **Binary (FlatBuffers)** |

## Conclusion
By sharding metadata into the pool using FlatBuffers, Neusnet is as durable as the storage it manages. It trades a single point of failure (the monolithic JSON) for a recursive web of trust that remains high-performance regardless of dataset size.
