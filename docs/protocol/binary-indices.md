# Protocol: Binary Indices (FlatBuffers)

## Overview
As of Neusnet v1.0-Alpha (Session 18), the protocol has moved from JSON-serialized shards to a high-performance **Binary Index** format based on [FlatBuffers](https://google.github.io/flatbuffers/).

Shifting to binary indices provides:
1. **Zero-Copy Deserialization**: Directory entries can be read directly from memory without parsing strings into JS objects.
2. **Deterministic Layout (for one encoder)**: `encodeBucketIndex` (`src/core/flatbuffers/codec.ts`) always issues the same builder calls in the same order, so the same index yields the same bytes and hash. Entries are still sorted by `name` (`compareProtocolStrings`) *before* encoding; FlatBuffers keeps vector order, it does not sort.
3. **Resource Efficiency**: Significant RAM and CPU savings on resource-constrained devices (e.g., mobile nodes or IoT relays).

## Technical Specifications

### Schema (`src/core/flatbuffers/schema/idx.fbs`)

```fbs
namespace Neusnet;

enum EntryType: byte {
  File = 0,
  Directory = 1
}

table DirectoryEntry {
  name: string (required);
  type: EntryType;
  hash: string (required);    // "sha256:<hex>"
  size: long;                 // Int64 for TB+ file support
  count: int;                 // 1 for files, recursive file count for directories
  mime_type: string;          // files only
  modified: string (required); // ISO-8601
}

table BucketIndex {
  bucket_id: string (required);
  path: string (required);
  entries: [DirectoryEntry];
}

root_type BucketIndex;
```

The `.fbs` file is the source of truth; regenerate bindings with `flatc` after editing it (see `CLAUDE.md`).

### Key Implementation Details
- **Int64 Support**: File sizes are stored as 64-bit integers (`long`) to ensure the protocol won't choke as Neusnet handles massive datasets (TB+).
- **UTF-8 Alignment**: All strings (names, hashes, modified dates) are stored as UTF-8.
- **VTable Resilience**: The protocol uses FlatBuffers' VTable system to handle optional fields (like `mime_type` for directories) and provide forward/backward compatibility.

## The Three Laws of Binary Shards

To maintain protocol health during the "Manual Compiler" phase of Neusnet development, all implementations must follow these rules:

### 1. The Law of Appending
If you add a new field to the schema, **only add it to the end** of the table. Never reorder existing fields, as this breaks the VTable offsets for every existing node in the network.

### 2. The Law of Tests
Every modification to the encoder or decoder **must** pass the Round-Trip test (`Object -> Encode -> Decode -> Compare`). This is the only shield against "Offset Drift" in manual implementations.

### 3. The Law of Defaults
Always assumes a field might be missing from the buffer. Implementations must explicitly check field offsets and return established default values (e.g., `0` for size, `"file"` for type) if the field is omitted.

## Resilience
The move to binary indices is the foundation for **Phase 2: Resilient Sync Engine**, enabling nodes to verify and patch partial directory trees with extreme efficiency during unstable network conditions.
