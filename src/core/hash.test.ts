import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import {
  calculateFileHash,
  calculateHash,
  calculateMerkleRoot,
  isHash,
  sanitizeHash,
  validateHash,
} from "./hash";

describe("Hashing Engine", () => {
  const testDir = join(import.meta.dir, "../../test/hash");

  beforeAll(async () => {
    await mkdir(testDir, { recursive: true });
  });

  afterAll(async () => {
    await rm(testDir, { recursive: true, force: true });
  });

  // --- calculateFileHash ---

  test("should correctly hash a standard string", async () => {
    const filePath = join(testDir, "hello.txt");
    const content = "Neusnet";
    // echo -n "Neusnet" | sha256sum
    const expected = "76757476a15e78828c98e620bd029e9ce3d0c57bbc532c7d75f7c9f11ba1830e";

    await writeFile(filePath, content);
    const hash = await calculateFileHash(filePath);

    expect(hash).toBe(expected);
  });

  test("should correctly hash an empty file", async () => {
    const filePath = join(testDir, "empty.txt");
    // echo -n "" | sha256sum (The standard empty SHA-256)
    const expected = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    await writeFile(filePath, "");
    const hash = await calculateFileHash(filePath);

    expect(hash).toBe(expected);
  });

  test("calculateFileHash produces a 64-char hex string", async () => {
    const filePath = join(testDir, "binary.bin");
    await writeFile(filePath, Buffer.from([0x00, 0xff, 0xde, 0xad, 0xbe, 0xef]));
    const hash = await calculateFileHash(filePath);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });

  // --- calculateHash ---

  test("calculateHash hashes a Uint8Array deterministically", () => {
    const data = new TextEncoder().encode("hello");
    const h1 = calculateHash(data);
    const h2 = calculateHash(data);
    expect(h1).toBe(h2);
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
  });

  test("calculateHash produces different results for different inputs", () => {
    const a = calculateHash(new TextEncoder().encode("alpha"));
    const b = calculateHash(new TextEncoder().encode("beta"));
    expect(a).not.toBe(b);
  });

  // --- validateHash ---

  test("validateHash accepts a valid 64-char hex hash", () => {
    expect(() => validateHash("a".repeat(64))).not.toThrow();
  });

  test("validateHash accepts a sha256:-prefixed hash", () => {
    expect(() => validateHash("sha256:" + "b".repeat(64))).not.toThrow();
  });

  test("validateHash rejects a hash that is too short", () => {
    expect(() => validateHash("abc123")).toThrow("Security Violation");
  });

  test("validateHash rejects a hash that is too long", () => {
    expect(() => validateHash("a".repeat(65))).toThrow("Security Violation");
  });

  test("validateHash rejects a hash with non-hex characters", () => {
    expect(() => validateHash("z".repeat(64))).toThrow("Security Violation");
  });

  test("validateHash rejects an empty string", () => {
    expect(() => validateHash("")).toThrow("Security Violation");
  });

  // --- isHash ---

  test("isHash returns true for valid hash", () => {
    expect(isHash("f".repeat(64))).toBe(true);
  });

  test("isHash returns true for sha256:-prefixed valid hash", () => {
    expect(isHash("sha256:" + "c".repeat(64))).toBe(true);
  });

  test("isHash returns false for invalid hash", () => {
    expect(isHash("not-a-hash")).toBe(false);
    expect(isHash("")).toBe(false);
    expect(isHash("a".repeat(63))).toBe(false);
    expect(isHash("a".repeat(65))).toBe(false);
  });

  // --- sanitizeHash ---

  test("sanitizeHash strips sha256: prefix", () => {
    const raw = "a".repeat(64);
    expect(sanitizeHash(`sha256:${raw}`)).toBe(raw);
  });

  test("sanitizeHash is a no-op for a plain hex hash", () => {
    const raw = "b".repeat(64);
    expect(sanitizeHash(raw)).toBe(raw);
  });

  test("sanitizeHash returns empty string for falsy input", () => {
    expect(sanitizeHash("")).toBe("");
  });

  // --- calculateMerkleRoot ---

  test("calculateMerkleRoot returns a sha256:-prefixed string", () => {
    const root = calculateMerkleRoot(["a".repeat(64), "b".repeat(64)]);
    expect(root).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  test("calculateMerkleRoot is deterministic regardless of input order", () => {
    const h1 = "a".repeat(64);
    const h2 = "b".repeat(64);
    const root1 = calculateMerkleRoot([h1, h2]);
    const root2 = calculateMerkleRoot([h2, h1]);
    expect(root1).toBe(root2);
  });

  test("calculateMerkleRoot changes when hashes change", () => {
    const root1 = calculateMerkleRoot(["a".repeat(64)]);
    const root2 = calculateMerkleRoot(["b".repeat(64)]);
    expect(root1).not.toBe(root2);
  });

  test("calculateMerkleRoot works for empty list", () => {
    const root = calculateMerkleRoot([]);
    expect(root).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  test("calculateMerkleRoot strips sha256: prefix from inputs before hashing", () => {
    const raw = "c".repeat(64);
    const root1 = calculateMerkleRoot([raw]);
    const root2 = calculateMerkleRoot([`sha256:${raw}`]);
    expect(root1).toBe(root2);
  });
});
