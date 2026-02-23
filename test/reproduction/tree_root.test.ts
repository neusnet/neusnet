import { expect, it, describe } from "bun:test";
import { normalizePath } from "../../src/core/utils/paths";
import { parseProtocolUri } from "../../src/core/resolve";

describe("Path Resolution Edge Cases", () => {
  it("should normalize root paths to empty string", () => {
    expect(normalizePath("/")).toBe("");
    expect(normalizePath("")).toBe("");
  });

  it("should parse neus://domain/ correctly", () => {
    const { virtualPath } = parseProtocolUri("neus://alice.com/");
    expect(virtualPath).toBe("/");
    expect(normalizePath(virtualPath)).toBe("");
  });

  it("should parse neus://domain correctly", () => {
    const { virtualPath } = parseProtocolUri("neus://alice.com");
    expect(virtualPath).toBe("/");
    expect(normalizePath(virtualPath)).toBe("");
  });

  it("should match root bucket (path: '') when normalizedPath is ''", () => {
    const buckets = [{ path: "" }];
    const normalizedPath = "";

    const bucket = buckets.find(b => {
      const bPath = normalizePath(b.path);
      return bPath === "" || normalizedPath === bPath || normalizedPath.startsWith(bPath + "/");
    });

    expect(bucket).toBeDefined();
  });
});
