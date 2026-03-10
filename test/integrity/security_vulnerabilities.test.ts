import { describe, expect, test } from "bun:test";
import { getPoolPath } from "../../src/core/storage";

describe("Security Vulnerabilities (Regression Tests)", () => {
  const storageRoot = "/var/neus";

  test("PATH TRAVERSAL: should block attempts to escape the storage pool", () => {
    const traversalAttempts = [
      "../etc/passwd",
      "../../etc/passwd",
      "pool/../../../etc/shadow",
      "sha256/../../windows/system32/config/sam",
      "anything/../../../../tmp/malicious.sh",
      "\0", // Null byte injection
    ];

    for (const attempt of traversalAttempts) {
      expect(() => getPoolPath(attempt, storageRoot)).toThrow(/Security Violation|Invalid hash format/);
    }
  });

  test("INJECTION: should block non-hexadecimal and malicious characters", () => {
    const injectionAttempts = [
      "; rm -rf /",
      "$(whoami)",
      "`id`",
      "& reboot",
      "| nc -e /bin/sh",
      "g".repeat(64), // Valid length, invalid hex
      "sha256:12345", // Too short
      "1234".repeat(17), // Too long
    ];

    for (const attempt of injectionAttempts) {
      expect(() => getPoolPath(attempt, storageRoot)).toThrow(/Security Violation|Invalid hash format/);
    }
  });

  test("VALID HASH: should allow valid SHA-256 strings", () => {
    const validHash = "a".repeat(64);
    const path = getPoolPath(validHash, storageRoot);

    // Normalize slashes for cross-platform assertion readability
    const normalizedPath = path.replace(/\\/g, "/");

    expect(() => getPoolPath(validHash, storageRoot)).not.toThrow();
    expect(normalizedPath).toContain("/pool/sha256/aa/aa/aa/");
  });
});
