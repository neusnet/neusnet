import { expect, it, describe } from "bun:test";
import { normalizePath } from "../../src/core/utils/paths";

describe("Bucket Matching Logic", () => {
  it("should find the root bucket for root path", () => {
    const buckets = [
      { path: "docs", id: "docs" },
      { path: "", id: "root" }
    ];

    const sortedBuckets = [...buckets].sort((a, b) => b.path.length - a.path.length);
    const normalizedPath = "";

    const bucket = sortedBuckets.find(bucket => {
      const bPath = normalizePath(bucket.path);
      return bPath === "" || normalizedPath === bPath || normalizedPath.startsWith(bPath + "/");
    });

    expect(bucket).toBeDefined();
    expect(bucket?.id).toBe("root");
  });

  it("should find specific bucket over root bucket", () => {
    const buckets = [
      { path: "docs", id: "docs" },
      { path: "", id: "root" }
    ];

    const sortedBuckets = [...buckets].sort((a, b) => b.path.length - a.path.length);
    const normalizedPath = "docs/intro.md";

    const bucket = sortedBuckets.find(bucket => {
      const bPath = normalizePath(bucket.path);
      // Replicating the logic in tree.ts
      return bPath === "" || normalizedPath === bPath || normalizedPath.startsWith(bPath + "/");
    });

    expect(bucket).toBeDefined();
    expect(bucket?.id).toBe("docs");
  });

  it("should find root bucket for any path if it is the only one", () => {
    const buckets = [
      { path: "", id: "root" }
    ];

    const sortedBuckets = [...buckets].sort((a, b) => b.path.length - a.path.length);
    const normalizedPath = "random/path.txt";

    const bucket = sortedBuckets.find(bucket => {
      const bPath = normalizePath(bucket.path);
      return bPath === "" || normalizedPath === bPath || normalizedPath.startsWith(bPath + "/");
    });

    expect(bucket).toBeDefined();
    expect(bucket?.id).toBe("root");
  });
});
