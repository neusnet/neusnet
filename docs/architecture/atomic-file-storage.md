# Architectural Summary: Atomic File Storage in Neusnet

The **Neusnet protocol** adopts an **Atomic File (Full Copy)** storage model for its V1 implementation. When a user publishes a new version of an existing file, the server stores the entire new blob as a distinct entity rather than calculating and storing only the binary differences (sharding).

---

## 1. Rationale for Radical Simplicity

### Workload Alignment (WORM)
In an archival context, files are effectively **"Write Once, Read Many" (WORM)**. When the primary assets are finished works like high-resolution videos or digitized books, the need for block-level delta encoding disappears. Archival data is "cold" and does not undergo the constant, small-block writes that justify the overhead of a sharded deduplication system.

### Data Resiliency & Recoverability
Atomic files are their own **source of truth**. In an archival system, fragmentation is a risk. By keeping files whole, if the metadata layer or database fails, the data remains human-readable and recoverable directly from the disk. This is the highest priority for a preservation-focused protocol, ensuring an easier rebuild in the event of manifest loss.

### Network Simplicity
For small documents, the difference between sending a 10KB delta and a 50KB whole file is negligible compared to the complexity of managing a distributed Merkle-tree sync for those fragments. This keeps the network layer lean and reliable.

### High-Speed I/O
Modern storage hardware is optimized for sequential reads of large files. Serving a whole file avoids the "stitching" overhead and high IOPS (**Input/Output Operations Per Second**) required by sharded systems.

### Security and Auditability
By avoiding the complexity of Merkle-leaf management and block-level deduplication, the core protocol remains lean. This reduction in the attack surface makes the system easier to audit for security vulnerabilities and bugs.

---

## 2. The Garbage Collection (GC) Advantage

By treating versions as whole files, the GC logic remains efficient and deterministic:

- **Reference Counting**: The GC only needs to check if a specific File Hash is referenced by any active "Manifest" or "Pin."
- **No Dependency Graphs**: There is no risk of a "dangling shard" (where deleting one file accidentally corrupts another that shared its data).

---

## 3. Documentation of Edge Cases

While this model is robust, it creates specific behaviors during frequent updates:

| Scenario | Behavior | Impact |
| :--- | :--- | :--- |
| **Small Metadata Edit** | A 1GB file with a 1-byte change results in 2GB of storage used. | High Storage Cost for high-frequency updates of large files. |
| **Network Sync** | The entire file must be re-propagated to edge servers. | High Bandwidth Usage during the sync phase of a new version. |
| **Deduplication** | Identical files with different names are stored twice. | Redundancy exists unless a global hash-to-path index is used. |

 ---

## 4. The Middle Ground: Client-Side Orchestration

One of the most powerful justifications for atomic storage is that "Chunking" can always be added as a layer **on top** of Neusnet without complicating the core protocol.

### The "Unix Philosophy" of Data
If Neusnet handles the Distribution and Federation of atomic blobs perfectly, it doesn't need to understand the internal structure of those blobs. By pushing the "chunking" logic to the client-side or a separate utility, the core protocol remains clean, fast, and remarkably stable. A user could split a 10GB database into 100MB atomic blobs themselves before pushing to Neusnet. Neusnet sees 100 stable, independent blobs; it doesn't need to know they are related.

### Why this is an Architectural "Win":
- **Protocol Agnosticism**: Neusnet becomes a "dumb pipe" for smart data. Whether it's a 10MB image or a 100MB chunk of a massive SQL dump, the daemon treats them with the same priority and validation logic.
- **Encryption at the Edge**: If the user chunks the file locally before publishing, they can also encrypt those chunks locally. Neusnet mirrors the encrypted blobs (**"Blind Mirroring"**), and the federation remains zero-knowledge.
- **Parallelism for Free**: If a client splits a 1GB file into 10 chunks, it can push those 10 chunks to 10 different Neusnet nodes simultaneously. The protocol doesn't need a "multi-part upload" feature because every chunk is just a standard, independent blob.

---

## 4. Performance Benchmarks: Sequential vs. Sharded I/O

To reach "Elite" performance, Neusnet optimizes for the underlying physical characteristics of modern SSD/NVMe hardware. By avoiding block-level sharding at the protocol layer, we achieve near-line-speed retrieval.

### Comparative Retrieval Analysis
*Estimated performance on standard SATA-SSD hardware (540MB/s theoretical peak).*

| Feature | **Neusnet (Atomic/Sequential)** | **IPFS/BitTorrent (Sharded/Random)** |
| :--- | :--- | :--- |
| **I/O Pattern** | **Sequential Read** | Random Seek / Stitching |
| **I/O Operations** | 1 syscall per file | Hundreds of syscalls per large file |
| **Effective Speed** | **480 - 520 MB/s** | 60 - 120 MB/s |
| **CPU Overhead** | Negligible (Kernel Cache) | High (Block Verification/Stitching) |
| **Video Seeking** | Instant (Native Range Support) | Variable (Shard Fetch Latency) |

**The "Atomic Win"**: In an archival scenario where retrieval speed is as critical as storage efficiency, Neusnet’s decision to store whole blobs allows the OS kernel to fully leverage its look-ahead cache and sequential optimization, resulting in up to **5x faster content delivery** compared to sharded peer-to-peer networks.

---

## Design Philosophy

> "Storage is cheap; complexity is expensive."

Neusnet assumes that server operators (Edge Peers) provide sufficient TB-scale storage to favor durability over simplicity. The "S3-scale" problems of extreme deduplication and global shard management are optimizations for a different business model. For a durable, federated archive, simplicity is the better feature.
