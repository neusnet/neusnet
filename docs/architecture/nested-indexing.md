# Edge Case: Flat Index Scalability Bottleneck

## The Problem: The "Big Bucket" Syndrome
Currently, Neusnet uses a **Flat Indexing** strategy. While this is simple to implement and works well for small to medium repositories, it encounters a significant architectural "edge case" when handling large-scale datasets (e.g., millions of files or deep hierarchies).

In the current flat model:
1.  **Memory Exhaustion**: To render even a single subfolder, the server or gateway must load the *entire* bucket's JSON manifest into memory.
2.  **High Latency**: Parsing a 50MB+ JSON file for every request is computationally expensive and slow for the user.
3.  **Inefficient Updates**: Changing a single file in a deep directory requires re-hashing and re-writing the entire global index.

## The Solution: Nested Indexing (Merkle-DAG)
To ensure "infinite scalability," Neusnet is transitioning to a **Nested Indexing** architecture, inspired by Git Trees and IPFS UnixFS.

### 1. Structural Transformation
Instead of one massive file list, each directory becomes its own **content-addressed blob** in the `pool/`.

**A Directory Index Blob now contains:**
- **Files**: `[name, size, hash, mime_type]`
- **Subdirectories**: `[name, index_hash]` (pointing to another blob)

### 2. Implementation Strategy: Bottom-Up Ingest
The ingestion process recursively processes the filesystem from the leaves to the root:
1.  Hash all files in a folder.
2.  Create an Index Blob for that folder.
3.  Backtrack to the parent folder and include the *hash* of the child folder's Index Blob.
4.  The final Root Hash represents the entire state of the bucket.

### 3. Impact on Performance & Edge Cases
- **O(1) Metadata Loading**: The Gateway UI only needs to fetch the specific Index Blob for the folder the user is currently looking at. Browsing a folder with 10 files is just as fast in a 1TB bucket as it is in a 1MB bucket.
- **Structural Deduplication**: If two users publish the exact same folder structure in different buckets, they will resolve to the same Index Hash, saving massive amounts of storage.
- **Lazy Resolution**: Resolving a path like `/images/vacation/cat.jpg` becomes a fast, multi-step traversal rather than a linear search through a massive list.

## Conclusion
Transitioning to a Merkle-DAG structure moves Neusnet from a "toy" protocol to a professional-grade content-addressed network capable of handling modern web scale.
