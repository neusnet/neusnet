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
});
