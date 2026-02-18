# Neusnet Protocol Design: Technical Guardrails (v1.0)

## Overview
Neusnet implements a tiered system of validation thresholds—referred to as "Guardrails"—to ensure the protocol remains performant, scalable, and secure across heterogeneous hardware (from high-end servers to mobile clients).

---

## 1. Per-Bucket File Limit (`WARN_FILES_PER_BUCKET = 5,000`)

### Justification
- **Selective Mirroring Granularity**: Neusnet's core feature is the ability for users to choose *what* to mirror. If a bucket contains 50,000 files, the user's choice becomes "all or nothing." A 5,000-file limit nudges publishers toward logical, granular grouping (e.g., separating "Videos" from "Photos").
- **UI Performance**: Client dashboards often need to render file lists. Many web-based or mobile UIs struggle to handle DOM lists or lists of objects exceeding 5k–10k items without specialized virtualization logic.

---

## 2. Per-Domain Bucket Limit (`WARN_BUCKETS_PER_DOMAIN = 20`)

### Justification
- **Index Overhead**: Every bucket in a manifest requires metadata (total size, root hash, paths). Having hundreds of tiny buckets creates a "Fragmented Index," where the overhead of the bucket definitions rivals the value of the actual data.
- **Client Sync Logic**: When a client checks for updates, it compares the manifests. A manifest with a small number of logical buckets is much faster to "diff" and reconcile than one with an overwhelming number of logical partitions.

---

## 3. Global File Limit (`WARN_TOTAL_FILES = 20,000`)

### Justification
- **The "JSON Tax"**: JSON parsing in JavaScript is a blocking, synchronous operation. A manifest containing 20,000 `FileMetadata` objects results in a JSON string of approximately 5MB.
- **Heap Memory**: Once parsed into an in-memory object, 5MB of raw JSON can consume 20MB–50MB of RAM. 20,000 files represents the "sweet spot" where a manifest is large enough for a massive personal site or research dataset, but small enough to be portable across lower-memory devices.

---

## 4. Absolute Payload Size Limit (`MAX_MANIFEST_SIZE_MB = 10`)

### Justification
- **Network Latency**: A protocol manifest is a "blocking metadata" requirement. A client cannot start verified downloads until the manifest is fetched and verified. 10MB is a reasonable upper limit for a metadata index; anything larger suggests that data (blobs) is being inappropriately stored as metadata.
- **Cryptographic Bottleneck**: Every manifest must be canonicalized and signed/verified. Ed25519 verification is extremely fast, but the `JSON.stringify` and `TextEncoder` operations on massive strings (e.g., 50MB+) create significant CPU spikes that degrade user experience.

---

## The "Defense in Depth" Philosophy
While individual buckets are checked, the manifest-level checks ensure publishers cannot "game" the system. A publisher might have 20 buckets with 4,000 files each (all within bucket limits), but the `WARN_TOTAL_FILES` check will correctly flag the resulting 80,000-file manifest as a performance risk.

## Summary for Thesis Defense
> "Guardrails in Neusnet are not arbitrary constraints; they are architectural nudges. They enforce the 'Encapsulation Principle'—the idea that high-entropy or massive file sets should be archived rather than individually indexed. This preserves the manifest as a lightweight, agile index, ensuring the protocol remains viable on decentralized, consumer-grade hardware."
