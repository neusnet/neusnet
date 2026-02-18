# Neusnet Philosophy: Entropy & The Small File Problem

## The Challenge
Neusnet is a manifest-based protocol where every file is explicitly listed with its hash, size, and metadata. While this provides excellent granularity for selective mirroring, it creates a scalability bottleneck when dealing with "High-Entropy, High-Count" directories (e.g., `node_modules`, `.git`, or massive icon sets).

## The Manifest Bloat Problem
Each `FileMetadata` entry in a Neusnet manifest costs approximately **200-250 bytes**.
- **1,000 files** = 250 KB
- **10,000 files** = 2.5 MB
- **100,000 files** = 25 MB (Significant latencies for parsing and signing)

If a publisher attempts to mirror a directory with 50,000 tiny files (e.g., source code dependencies), the overhead of the manifest itself begins to rival the size of the data being distributed.

## The Encapsulation Principle
Neusnet enforces a philosophy of **curated distribution**.

### Rule of Alphabetic Order
If a collection of files is logically a "single unit" that users almost always download together (like a library's source code or a specific release), then that collection should be **encapsulated** into a single archive (e.g., `.zip`, `.tar.gz`) before being added to Neusnet.

### Benefits of Encapsulation:
1. **Manifest Efficiency**: Reduces thousands of metadata entries into a single entry.
2. **Network Performance**: Sequential transfer of one large file is significantly faster than the overhead of hundreds of small HTTP requests.
3. **Identity Stability**: A single hash for the archive is easier to verify and audit than thousands of individual file hashes.

## Recommended Thresholds (v1.0)
To guide publishers toward efficient behavior, Neusnet implements warning thresholds at the creation layer:
- **`WARN_FILES_PER_BUCKET` (5,000)**: Nudges the user to split logical groups.
- **`WARN_TOTAL_FILES` (20,000)**: Warns against creating "Monster Manifests" that could crash mobile or low-power clients.

## Thesis Defense Argument: "Data vs. Metadata"
> "Neusnet prioritizes the health of the metadata layer. By discouraging the listing of ephemeral or high-entropy small files, we ensure that the global manifest remains a lightweight index rather than a heavy database. Users wanting to distribute complex directory structures are encouraged to treat them as logical blobs (archives), preserving the protocol's performance for its primary use case: curated, sovereign content distribution."
