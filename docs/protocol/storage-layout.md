# Protocol: Storage Layout (The Pool)

## Overview
Neusnet uses a Content-Addressable Storage (CAS) pool. Data is not stored by filename, but by the cryptographic hash of its contents.

## Sharding Strategy
To prevent thousands of files from sitting in a single directory (which causes filesystem performance degradation), the Neusnet pool uses a **2-2-2 sharding** strategy based on the SHA-256 hash.

### Directory Structure
`storage_root/pool/sha256/[prefix1]/[prefix2]/[prefix3]/[full_hash]`

Example for hash `1081b97f8183e0b9...`:
`pool/sha256/10/81/b9/1081b97f8183e0b9f07504f08dd8dcc94999dc645e072971273053c53673f089`

## Benefits
1.  **Deduplication**: If two files have the same content, they share the same blob in the pool, saving disk space across multiple buckets or domains.
2.  **Integrity**: The hash is the filename. If the content is tampered with, it no longer matches the path, and the node will detect the failure during a health check.
3.  **Scalability**: By splitting hashes into subdirectories, it is ensured that no single folder contains more than 256 entries, keeping directory lookups extremely fast on any OS (Linux, Windows, macOS).

## Handling Manifests
The local node keeps its own manifest in the root of the storage directory as `manifest.json`, and each mirrored domain's copy at `mirror/<domain>/manifest.json`.

**The Pool Content**: Note that the sharded pool contains both raw content files and [Binary Merkle Shards](binary-indices.md). Because both are content-addressed, they share the same storage structure.
