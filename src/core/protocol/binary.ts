import { type BucketIndex, type DirectoryEntry } from "../..";
import * as flatbuffers from "flatbuffers";

/**
 * Neusnet Binary Protocol constants (derived from idx.fbs)
 */
const VOFFSET_ENTRIES = 8;
const VOFFSET_ENTRY_NAME = 4;
const VOFFSET_ENTRY_TYPE = 6;
const VOFFSET_ENTRY_HASH = 8;
const VOFFSET_ENTRY_SIZE = 10;
const VOFFSET_ENTRY_COUNT = 12;
const VOFFSET_ENTRY_MIME = 14;
const VOFFSET_ENTRY_MODIFIED = 16;

/**
 * Encodes a BucketIndex into a binary FlatBuffer.
 *
 * Technical Note: This replaces JSON.stringify for sharded indices.
 *
 * @param index The BucketIndex to encode.
 * @returns A Uint8Array containing the binary FlatBuffer.
 */
export function encodeBucketIndex(index: BucketIndex): Uint8Array {
  const builder = new flatbuffers.Builder(1024);

  // 1. Prepare strings and neste entries
  const entryOffsets: number[] = [];

  // Process entries in reverse because FlatBuffers builds the buffer from back-to-front
  for (let i = index.entries.length - 1; i >= 0; i--) {
    const entry = index.entries[i]; // DirectoryEntry
    const nameOff = builder.createString(entry?.name); // name
    const hashOff = builder.createString(entry?.hash); // hash
    const mimeOff = entry?.mime_type ? builder.createString(entry?.mime_type) : 0; // mime_type
    const modOff = builder.createString(entry?.modified); // modified

    builder.startObject(7); // DirectoryEntry has 7 fields
    builder.addFieldOffset(0, nameOff, 0); // name
    builder.addFieldInt8(1, entry?.type == "directory" ? 1 : 0, 0); // type
    builder.addFieldOffset(2, hashOff, 0); // hash
    builder.addFieldInt64(3, BigInt(entry?.size || 0), BigInt(0)); // size (long)
    builder.addFieldInt32(4, entry?.count || 0, 0); // count
    if (mimeOff) builder.addFieldOffset(5, mimeOff, 0); // mime_type
    builder.addFieldOffset(6, modOff, 0); // modified
    entryOffsets.push(builder.endObject());
  }

  // 2. Create the entries vector MANUALLY (we're not using OS kernel lib)
  // In v25, use startVector(4 bytes per offset, length, 4-byte alignment)
  builder.startVector(4, entryOffsets.length, 4);
  for (let i = 0; i < entryOffsets.length; i++) {
    builder.addOffset(entryOffsets[i]!);
  }
  const entriesVectorOff = builder.endVector();

  // 3. Finish the root BucketIndex table
  const bucketIndexOff = builder.createString(index.bucket_id);
  const pathOff = builder.createString(index.path);

  builder.startObject(3); // BucketIndex has 3 fields
  builder.addFieldOffset(0, bucketIndexOff, 0); // bucket_id
  builder.addFieldOffset(1, pathOff, 0); // path
  builder.addFieldOffset(2, entriesVectorOff, 0); // entries

  const root = builder.endObject();
  builder.finish(root);

  return builder.asUint8Array();
}

/**
 * Decodes a binary FlatBuffer into a logic-friendly BucketIndex.
 *
 * Technical Note: This performs a 'shallow' conversion. In a high-traffic
 * scenario, we would use more granular accessors to avoid any object creation.
 *
 * @param data The binary FlatBuffer to decode.
 * @returns The decoded BucketIndex.
 */
export function decodeBucketIndex(data: Uint8Array): BucketIndex {
  const buf = new flatbuffers.ByteBuffer(data);
  const root = buf.readInt32(buf.position()) + buf.position();
  const vtable = root - buf.readInt32(root);

  const getOffset = (fieldOffset: number) => {
    return fieldOffset < buf.readInt16(vtable) ? buf.readInt16(vtable + fieldOffset) : 0;
  };

  const readString = (fieldOffset: number) => {
    const off = getOffset(fieldOffset);
    if (off === 0) return "";
    return buf.__string(root + off) as string;
  };

  // 1. Read standard fields
  const bucket_id = readString(4);
  const path = readString(6);

  // 2. Resolve Entries Vector
  const entries: DirectoryEntry[] = [];
  const entriesOff = getOffset(VOFFSET_ENTRIES);

  if (entriesOff !== 0) {
    const vectorPos = root + entriesOff + buf.readInt32(root + entriesOff);
    const length = buf.readInt32(vectorPos);

    for (let i = 0; i < length; i++) {
      const entryStart = vectorPos + 4 + (i * 4);
      const entryPos = entryStart + buf.readInt32(entryStart);
      const entryVTable = entryPos - buf.readInt32(entryPos);

      const getEntryOff = (fo: number) => fo < buf.readInt16(entryVTable) ? buf.readInt16(entryVTable + fo) : 0;
      const readEntryString = (fo: number) => {
        const o = getEntryOff(fo);
        return o === 0 ? "" : buf.__string(entryPos + o) as string;
      };

      const typeOff = getEntryOff(VOFFSET_ENTRY_TYPE);
      const sizeOff = getEntryOff(VOFFSET_ENTRY_SIZE);
      const countOff = getEntryOff(VOFFSET_ENTRY_COUNT);

      entries.push({
        name: readEntryString(VOFFSET_ENTRY_NAME),
        type: typeOff === 0 || buf.readInt8(entryPos + typeOff) === 0 ? "file" : "directory",
        hash: readEntryString(VOFFSET_ENTRY_HASH),
        size: sizeOff === 0 ? 0 : Number(buf.readInt64(entryPos + sizeOff)),
        count: countOff === 0 ? 0 : buf.readInt32(entryPos + countOff),
        mime_type: readEntryString(VOFFSET_ENTRY_MIME) || undefined,
        modified: readEntryString(VOFFSET_ENTRY_MODIFIED)
      });
    }
  }

  return { bucket_id, path, entries };
}
