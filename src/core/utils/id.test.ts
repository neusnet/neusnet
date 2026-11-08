import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { canonicalDomain, FALLBACK_DOMAIN, isCanonicalDomain, resolveIdentity } from "./id";

describe("canonicalDomain", () => {
  test("brings a typed name to its one canonical spelling", () => {
    expect(canonicalDomain("Example.COM")).toBe("example.com");
    expect(canonicalDomain("example.com.")).toBe("example.com");
    expect(canonicalDomain("  example.com ")).toBe("example.com");
    expect(canonicalDomain("bücher.example")).toBe("xn--bcher-kva.example");
    expect(canonicalDomain("MyCoolNeusnetNode")).toBe("mycoolneusnetnode");
    expect(canonicalDomain("localhost")).toBe("localhost");
  });

  test("rejects names that can't be served", () => {
    // URL delimiters must not be cut off or decoded into a different, valid name
    for (const bad of ["", "my_node", "my node", "-node", "node-", "a..b", "../etc", "a/b", "a?b", "a#b", "a:80", "a@b", "ex%41mple.com", `${"a".repeat(250)}.com`]) {
      expect(canonicalDomain(bad)).toBeNull();
    }
  });

  test("isCanonicalDomain takes only the canonical form, without normalizing", () => {
    expect(isCanonicalDomain("example.com")).toBe(true);
    expect(isCanonicalDomain("localhost")).toBe(true);
    for (const raw of ["Example.com", "example.com.", "..%2F..%2Fetc", "m%C3%ADku.voc"]) {
      expect(isCanonicalDomain(raw)).toBe(false);
    }
  });
});

describe("resolveIdentity", () => {
  const previous = process.env.NEUS_DOMAIN;

  beforeEach(() => {
    delete process.env.NEUS_DOMAIN;
  });

  afterEach(() => {
    if (previous === undefined) delete process.env.NEUS_DOMAIN;
    else process.env.NEUS_DOMAIN = previous;
  });

  test("falls back to localhost when no domain is set: DNS never gates publishing", async () => {
    expect(await resolveIdentity({})).toEqual({ domain: FALLBACK_DOMAIN, isFallback: true });
  });

  test("takes the option first, then NEUS_DOMAIN, in canonical form", async () => {
    process.env.NEUS_DOMAIN = "Env.Example";
    expect(await resolveIdentity({})).toEqual({ domain: "env.example", isFallback: false });
    expect(await resolveIdentity({ domain: "MyCoolNeusnetNode" })).toEqual({ domain: "mycoolneusnetnode", isFallback: false });
  });

  test("refuses a name that could never be served", async () => {
    await expect(resolveIdentity({ domain: "my_node" })).rejects.toThrow('Invalid domain "my_node"');
  });
});
