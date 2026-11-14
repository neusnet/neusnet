import { describe, expect, test } from "bun:test";
import { isPlaintextRemote, resolvePeerOrigin } from "./peer";

describe("resolvePeerOrigin", () => {
  test("neus:// is always https", () => {
    expect(resolvePeerOrigin("neus://example.com")).toBe("https://example.com");
    expect(resolvePeerOrigin("neus://example.com/")).toBe("https://example.com");
  });

  test("neus:// keeps an explicit port and accepts an ip", () => {
    expect(resolvePeerOrigin("neus://example.com:8443")).toBe("https://example.com:8443");
    expect(resolvePeerOrigin("neus://203.0.113.7")).toBe("https://203.0.113.7");
  });

  test("neus:// rejects a path, query, fragment and credentials", () => {
    for (const peer of [
      "neus://example.com/docs",
      "neus://example.com?x=1",
      "neus://example.com#frag",
      "neus://user:pw@example.com"
    ]) {
      expect(() => resolvePeerOrigin(peer)).toThrow(/Invalid peer/);
    }
  });

  test("neus:// rejects an empty host", () => {
    expect(() => resolvePeerOrigin("neus://")).toThrow(/Invalid peer/);
  });

  test("http(s):// is used as given", () => {
    expect(resolvePeerOrigin("https://example.com")).toBe("https://example.com");
    expect(resolvePeerOrigin("http://localhost:22123")).toBe("http://localhost:22123");
  });

  test("a bare host is plain http on the node port", () => {
    expect(resolvePeerOrigin("miku")).toBe("http://miku:22123");
    expect(resolvePeerOrigin("miku:9000")).toBe("http://miku:9000");
  });

  test("a bare host that starts with 'http' is not mistaken for a URL", () => {
    expect(resolvePeerOrigin("httpbin.org")).toBe("http://httpbin.org:22123");
  });
});

describe("isPlaintextRemote", () => {
  test("flags http to a non-loopback host", () => {
    expect(isPlaintextRemote("http://example.com:22123")).toBe(true);
    expect(isPlaintextRemote("http://203.0.113.7:22123")).toBe(true);
  });

  test("does not flag loopback or https", () => {
    expect(isPlaintextRemote("http://localhost:22123")).toBe(false);
    expect(isPlaintextRemote("http://127.0.0.1:22123")).toBe(false);
    expect(isPlaintextRemote("http://[::1]:22123")).toBe(false);
    expect(isPlaintextRemote("https://example.com")).toBe(false);
  });
});
