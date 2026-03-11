import * as flatbuffers from "flatbuffers";
import { type BucketIndex, type DirectoryEntry } from "../../types";
import { EntryType, BucketIndex as FB_BucketIndex, DirectoryEntry as FB_DirectoryEntry } from "./idx_generated";

/**
 * Neusnet Binary Protocol: Official Implementation using Generated Bindings
 *
 * This implementation leverages the FlatBuffers compiler (flatc) to ensure
 * robust memory alignment and zero-copy performance.
 */

/**
 * Encodes a BucketIndex into a binary FlatBuffer.
 *
 * @param index The BucketIndex to encode.
 * @returns A Uint8Array containing the encoded BucketIndex.
 */
export function encodeBucketIndex(index: BucketIndex): Uint8Array {
  const builder = new flatbuffers.Builder(1024);

  // 1. Build Entry Objects
  const entryOffsets: number[] = [];

  // FlatBuffers handles vector ordering; iterate forward to preserve index order
  for (let i = 0; i < index.entries.length; i++) {
    const entry = index.entries[i];
    if (!entry) continue;

    const nameOff = builder.createString(entry.name);
    const hashOff = builder.createString(entry.hash);
    const mimeOff = entry.mime_type ? builder.createString(entry.mime_type) : 0;
    const modOff = builder.createString(entry.modified);

    FB_DirectoryEntry.startDirectoryEntry(builder);
    FB_DirectoryEntry.addName(builder, nameOff);
    FB_DirectoryEntry.addType(builder, entry.type === "directory" ? EntryType.Directory : EntryType.File);
    FB_DirectoryEntry.addHash(builder, hashOff);
    FB_DirectoryEntry.addSize(builder, BigInt(entry.size || 0));
    FB_DirectoryEntry.addCount(builder, entry.count || 0);
    if (mimeOff) FB_DirectoryEntry.addMimeType(builder, mimeOff);
    FB_DirectoryEntry.addModified(builder, modOff);
    entryOffsets.push(FB_DirectoryEntry.endDirectoryEntry(builder));
  }

  // 2. Build Entries Vector
  const entriesVectorOff = FB_BucketIndex.createEntriesVector(builder, entryOffsets);

  // 3. Build Root Table
  const bucketIdOff = builder.createString(index.bucket_id);
  const pathOff = builder.createString(index.path);

  FB_BucketIndex.startBucketIndex(builder);
  FB_BucketIndex.addBucketId(builder, bucketIdOff);
  FB_BucketIndex.addPath(builder, pathOff);
  FB_BucketIndex.addEntries(builder, entriesVectorOff);

  const root = FB_BucketIndex.endBucketIndex(builder);
  builder.finish(root);

  return builder.asUint8Array();
}

/**
 * Decodes a binary FlatBuffer into a logic-friendly BucketIndex.
 *
 * @param data The binary FlatBuffer to decode.
 * @returns The decoded BucketIndex.
 */
export function decodeBucketIndex(data: Uint8Array): BucketIndex {
  const bb = new flatbuffers.ByteBuffer(data);
  const fbIndex = FB_BucketIndex.getRootAsBucketIndex(bb);

  const entries: DirectoryEntry[] = [];
  const entriesLen = fbIndex.entriesLength();

  for (let i = 0; i < entriesLen; i++) {
    const fbEntry = fbIndex.entries(i)!;
    entries.push({
      name: fbEntry.name() || "",
      type: fbEntry.type() === EntryType.Directory ? "directory" : "file",
      hash: fbEntry.hash() || "",
      size: Number(fbEntry.size()), // Convert BigInt to Number as per DirectoryEntry interface
      count: fbEntry.count(),
      mime_type: fbEntry.mimeType() || undefined,
      modified: fbEntry.modified() || ""
    });
  }

  return {
    bucket_id: fbIndex.bucketId() || "",
    path: fbIndex.path() || "",
    entries
  };
}
