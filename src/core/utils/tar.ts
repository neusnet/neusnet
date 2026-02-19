/**
 * Minimal USTAR TAR Implementation
 *
 * Provides utilities to generate TAR archives on-the-fly without
 * external dependencies.
 */

/**
 * Generates a 512-byte USTAR header for a file.
 *
 * @param filename The path/name of the file within the archive
 * @param size The size of the file in bytes
 * @returns {Uint8Array} The 512-byte header
 */
export function generateTarHeader(filename: string, size: number): Uint8Array {
  const encoder = new TextEncoder();
  const header = new Uint8Array(512);

  // 1. Filename (Offset 0, Length 100)
  // We truncate to 99 to ensure a null terminator if needed,
  // though USTAR supports 100 char names.
  encoder.encodeInto(filename.substring(0, 99), header.subarray(0, 100));

  // 2. File Mode (Offset 100, Length 8) - 0000644 (rw-r--r--)
  encoder.encodeInto("0000644", header.subarray(100, 108));

  // 3. User ID (Offset 108, Length 8) - 0000000
  encoder.encodeInto("0000000", header.subarray(108, 116));

  // 4. Group ID (Offset 116, Length 8) - 0000000
  encoder.encodeInto("0000000", header.subarray(116, 124));

  // 5. File Size (Offset 124, Length 12) - Octal representation
  encoder.encodeInto(size.toString(8).padStart(11, "0"), header.subarray(124, 136));

  // 6. Modification Time (Offset 136, Length 12) - 00000000000 (static)
  encoder.encodeInto("00000000000", header.subarray(136, 148));

  // 7. Type Flag (Offset 156, Length 1) - '0' for normal file
  header[156] = 48; // ASCII '0'

  // 8. Checksum Area (Offset 148, Length 8)
  // First, fill with spaces for checksum calculation
  header.fill(32, 148, 156);
  let checksum = header.reduce((acc, b) => acc + b, 0);

  // Format: 6 octal digits, followed by null and then space
  encoder.encodeInto(checksum.toString(8).padStart(6, "0") + "\0 ", header.subarray(148, 156));

  return header;
}

/**
 * Calculates the padding required to align the file content to a 512-byte block.
 *
 * @param size The file size
 * @returns {Uint8Array} A zeroed Uint8Array of the required padding size
 */
export function generateTarPadding(size: number): Uint8Array {
  const paddingSize = (512 - (size % 512)) % 512;
  return new Uint8Array(paddingSize);
}

/**
 * Generates the "End of Archive" marker (two empty 512-byte blocks).
 *
 * @returns {Uint8Array} 1024 bytes of zeros
 */
export function generateTarFooter(): Uint8Array {
  return new Uint8Array(1024);
}
