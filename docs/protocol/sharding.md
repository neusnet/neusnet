# Protocol: Merkle Sharding (Manifests & Buckets)

## Overview
Neusnet uses a hierarchical sharding strategy to ensure that manifests remain lightweight even when the network contains millions of files.

## High-Level Structure
1.  **Root Manifest**: Contains metadata, the domain signature, and a list of **Buckets**.
2.  **Bucket**: A logical partition of the domain (e.g., `music`, `photos`).
3.  **Bucket Index (Shard)**: A separate binary blob stored in the content-addressable pool. It contains the actual list of files and their hashes for that specific bucket. (See [Binary Indices](binary-indices.md)).

## Why Sharding?
Instead of a single 50MB manifest, a Neusnet node serves a small 5KB Root Manifest. If a user only wants a file from the `music` bucket, the node only needs to retrieve the specific `music` index shard.

## Future: Nested Indexing
*Note: This section describes an upcoming architectural shift.*

Currently, sharding is handled at the **Bucket level**. The next iteration of the protocol will move toward **Nested Indexing** (Folder-based shards).

In this new model:
- A folder is itself a "blob" in the pool.
- A directory entry points to another shard hash rather than a list of files.
- This creates a true **Merkle Tree**, allowing for "Sparse Syncing" where a peer can browse a deep directory structure without ever downloading the indices of sibling folders.

## Integrity
The Root Manifest contains the `index_hash` for every bucket. Because the Root is signed by the domain owner, any tampering with a shard (Bucket Index) will change its hash and break the link to the signed Root, ensuring end-to-end cryptographic security.
