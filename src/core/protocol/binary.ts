import * as flatbuffers from "flatbuffers";
import { type BucketIndex, type DirectoryEntry } from "../..";

/**
 * Neusnet Binary Protocol: Robust Manual Implementation
 *
 * To ensure 100% reliability and compatibility with Bun's BigInt support
 * without version mismatch risks, a strongly-typed manual approach was adopted.
 *
 * Field IDs match src/core/schema/idx.fbs exactly.
 */

const SCHEMA = {
  BucketIndex: {
    ID: 0,
    PATH: 1,
    ENTRIES: 2,
    FIELDS: 3
  },
  DirectoryEntry: {
    NAME: 0,
    TYPE: 1,
    HASH: 2,
    SIZE: 3,
    COUNT: 4,
    MIME: 5,
    MODIFIED: 6,
    FIELDS: 7
  }
};

/**
 * Calculates the V-Table offset for a given field index.
 */
function voff(fieldIndex: number): number {
  return 4 + (fieldIndex * 2);
}

/**
 * Encodes a BucketIndex into a binary FlatBuffer.
 */
export function encodeBucketIndex(index: BucketIndex): Uint8Array {
  const builder = new flatbuffers.Builder(1024);

  // 1. Build Entry Objects
  const entryOffsets: number[] = [];

  // FlatBuffers builds from back to front
  for (let i = index.entries.length - 1; i >= 0; i--) {
    const entry = index.entries[i];
    if (!entry) continue;

    const nameOff = builder.createString(entry.name);
    const hashOff = builder.createString(entry.hash);
    const mimeOff = entry.mime_type ? builder.createString(entry.mime_type) : 0;
    const modOff = builder.createString(entry.modified);

    builder.startObject(SCHEMA.DirectoryEntry.FIELDS);
    builder.addFieldOffset(SCHEMA.DirectoryEntry.NAME, nameOff, 0);
    builder.addFieldInt8(SCHEMA.DirectoryEntry.TYPE, entry.type === "directory" ? 1 : 0, 0);
    builder.addFieldOffset(SCHEMA.DirectoryEntry.HASH, hashOff, 0);
    builder.addFieldInt64(SCHEMA.DirectoryEntry.SIZE, BigInt(entry.size || 0), BigInt(0));
    builder.addFieldInt32(SCHEMA.DirectoryEntry.COUNT, entry.count || 0, 0);
    if (mimeOff) builder.addFieldOffset(SCHEMA.DirectoryEntry.MIME, mimeOff, 0);
    builder.addFieldOffset(SCHEMA.DirectoryEntry.MODIFIED, modOff, 0);
    entryOffsets.push(builder.endObject());
  }

  // 2. Build Entries Vector
  builder.startVector(4, entryOffsets.length, 4);
  for (let i = 0; i < entryOffsets.length; i++) {
    builder.addOffset(entryOffsets[i]!);
  }
  const entriesVectorOff = builder.endVector();

  // 3. Build Root Table
  const bucketIdOff = builder.createString(index.bucket_id);
  const pathOff = builder.createString(index.path);

  builder.startObject(SCHEMA.BucketIndex.FIELDS);
  builder.addFieldOffset(SCHEMA.BucketIndex.ID, bucketIdOff, 0);
  builder.addFieldOffset(SCHEMA.BucketIndex.PATH, pathOff, 0);
  builder.addFieldOffset(SCHEMA.BucketIndex.ENTRIES, entriesVectorOff, 0);

  const root = builder.endObject();
  builder.finish(root);

  return builder.asUint8Array();
}

/**
 * Decodes a binary FlatBuffer into a logic-friendly BucketIndex.
 */
export function decodeBucketIndex(data: Uint8Array): BucketIndex {
  const buf = new flatbuffers.ByteBuffer(data);

  // Read root table pointer
  const root = buf.readInt32(buf.position()) + buf.position();
  const vtable = root - buf.readInt32(root);
  const vtableSize = buf.readInt16(vtable);

  const getOffset = (fieldIndex: number) => {
    const vo = voff(fieldIndex);
    return vo < vtableSize ? buf.readInt16(vtable + vo) : 0;
  };

  const readString = (fieldIndex: number) => {
    const off = getOffset(fieldIndex);
    return off === 0 ? "" : buf.__string(root + off) as string;
  };

  // 1. Read Root Table Fields
  const bucket_id = readString(SCHEMA.BucketIndex.ID);
  const path = readString(SCHEMA.BucketIndex.PATH);

  // 2. Resolve Entries Vector
  const entries: DirectoryEntry[] = [];
  const entriesOff = getOffset(SCHEMA.BucketIndex.ENTRIES);

  if (entriesOff !== 0) {
    const vectorPos = root + entriesOff + buf.readInt32(root + entriesOff);
    const length = buf.readInt32(vectorPos);

    for (let i = 0; i < length; i++) {
      const entryPtr = vectorPos + 4 + (i * 4);
      const entryPos = entryPtr + buf.readInt32(entryPtr);
      const entryVTable = entryPos - buf.readInt32(entryPos);
      const entryVTableSize = buf.readInt16(entryVTable);

      const getEntryOff = (fi: number) => {
        const vo = voff(fi);
        return vo < entryVTableSize ? buf.readInt16(entryVTable + vo) : 0;
      };

      const readEntryString = (fi: number) => {
        const o = getEntryOff(fi);
        return o === 0 ? "" : buf.__string(entryPos + o) as string;
      };

      const sizeOff = getEntryOff(SCHEMA.DirectoryEntry.SIZE);
      const typeOff = getEntryOff(SCHEMA.DirectoryEntry.TYPE);
      const countOff = getEntryOff(SCHEMA.DirectoryEntry.COUNT);
      const mimeOff = getEntryOff(SCHEMA.DirectoryEntry.MIME);

      entries.push({
        name: readEntryString(SCHEMA.DirectoryEntry.NAME),
        type: typeOff !== 0 && buf.readInt8(entryPos + typeOff) === 1 ? "directory" : "file",
        hash: readEntryString(SCHEMA.DirectoryEntry.HASH),
        size: sizeOff === 0 ? 0 : Number(buf.readInt64(entryPos + sizeOff)),
        count: countOff === 0 ? 0 : buf.readInt32(entryPos + countOff),
        mime_type: mimeOff === 0 ? undefined : (buf.__string(entryPos + mimeOff) as string),
        modified: readEntryString(SCHEMA.DirectoryEntry.MODIFIED)
      });
    }
  }

  return { bucket_id, path, entries };
}
