import { expect, test, describe } from "bun:test";
import { encodeBucketIndex, decodeBucketIndex } from "./binary";
import type { BucketIndex } from "../../types/protocol";

describe("Binary Protocol (FlatBuffers)", () => {
  test("Round-trip: Encode and Decode a complex BucketIndex", () => {
    const original: BucketIndex = {
      bucket_id: "test-bucket",
      path: "/docs",
      entries: [
        {
          name: "report.pdf",
          type: "file",
          hash: "sha256:1234567890abcdef",
          size: 1024 * 1024 * 5, // 5MB
          count: 1,
          mime_type: "application/pdf",
          modified: new Date().toISOString()
        },
        {
          name: "assets",
          type: "directory",
          hash: "sha256:fedcba0987654321",
          size: 2048,
          count: 10,
          modified: new Date().toISOString()
        }
      ]
    };

    const encoded = encodeBucketIndex(original);
    const decoded = decodeBucketIndex(encoded);

    expect(decoded.bucket_id).toBe(original.bucket_id);
    expect(decoded.path).toBe(original.path);
    expect(decoded.entries).toHaveLength(2);

    // Verify first entry (file)
    expect(decoded.entries[0]?.name).toBe("report.pdf");
    expect(decoded.entries[0]?.type).toBe("file");
    expect(decoded.entries[0]?.size).toBe(original.entries[0]?.size);
    expect(decoded.entries[0]?.mime_type).toBe("application/pdf");

    // Verify second entry (directory)
    expect(decoded.entries[1]?.name).toBe("assets");
    expect(decoded.entries[1]?.type).toBe("directory");
    expect(decoded.entries[1]?.count).toBe(10);
  });

  test("Edge Case: Empty entries vector", () => {
    const original: BucketIndex = {
      bucket_id: "empty-bucket",
      path: "/",
      entries: []
    };
    const decoded = decodeBucketIndex(encodeBucketIndex(original));
    expect(decoded.entries).toHaveLength(0);
    expect(decoded.bucket_id).toBe("empty-bucket");
  });

  test("Edge Case: Unicode, Large Files, and Zero Values", () => {
    const original: BucketIndex = {
      bucket_id: "unicode-bucket-🚀",
      path: "/path/to/data",
      entries: [
        {
          name: "miku-🎤.png",
          type: "file",
          hash: "sha256:abcd",
          size: 0, // Should be handled correctly even if omitted from buffer
          count: 1,
          modified: new Date().toISOString()
        },
        {
          name: "giant-file.iso",
          type: "file",
          hash: "sha256:giant",
          size: 10 * 1024 * 1024 * 1024, // 10GB (> 32-bit limit)
          count: 1,
          modified: new Date().toISOString()
        }
      ]
    };

    const decoded = decodeBucketIndex(encodeBucketIndex(original));
    
    expect(decoded.bucket_id).toBe("unicode-bucket-🚀");
    expect(decoded.entries[0]?.name).toBe("miku-🎤.png");
    expect(decoded.entries[0]?.size).toBe(0);
    expect(decoded.entries[1]?.size).toBe(10737418240);
  });
});
