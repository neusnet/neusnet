import { afterEach, beforeEach, describe, expect, test, spyOn, mock } from "bun:test";
import { transferAction } from "./transfer";
import * as dnsPromises from "dns/promises";

describe("Transfer Action", () => {
  let resolveTxtSpy: any;
  let fetchSpy: any;
  let originalEnv: any;
  
  beforeEach(() => {
    // Save process env
    originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "test"; // Ensure it throws instead of exiting

    // Mock DNS
    resolveTxtSpy = spyOn(dnsPromises, "resolveTxt").mockImplementation(async (domain) => {
      if (domain === "_neusnet.example.com") {
        return [["v=neus1; k=deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef"]];
      }
      throw new Error("NXDOMAIN");
    });

    // Mock global fetch to fail quickly when attempting to download the manifest
    fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async () => {
      return new Response("Not Found", { status: 404 });
    }) as any);
  });

  afterEach(() => {
    resolveTxtSpy.mockRestore();
    fetchSpy.mockRestore();
    process.env.NODE_ENV = originalEnv;
  });

  test("uses DNS TXT records to resolve identity when no key or peer is provided", async () => {
    // Should fail at fetch layer, meaning it passed DNS lookup
    let errorCaught = false;
    try {
      await transferAction("neus://example.com/file", "/tmp/store", { output: "/tmp/out" });
    } catch (e: any) {
      errorCaught = true;
      expect(e.message).toContain("HTTP 404");
    }

    expect(errorCaught).toBe(true);
    expect(resolveTxtSpy).toHaveBeenCalledWith("_neusnet.example.com");
    // It should construct the fetch URL properly based on the resolved domain (example.com -> http://example.com:22123)
    // Actually, transfer uses targetHost = peer || domain, so it fetches http://example.com:22123/neusnet.manifest.json
    expect(fetchSpy).toHaveBeenCalled();
    const fetchCall = fetchSpy.mock.calls[0][0];
    expect(fetchCall).toContain("example.com:22123");
  });

  test("fails if DNS TXT record does not exist", async () => {
    // Mock process.exit to avoid test crashing
    const exitSpy = spyOn(process, "exit").mockImplementation((code) => {
      throw new Error(`ProcessExited: ${code}`);
    });
    // Restore process env to non-test so it takes the exit(1) path just to verify?
    // Wait, the transfer.ts has process.exit(1) on DNS failure always, regardless of NODE_ENV!
    
    let errorCaught = false;
    try {
      await transferAction("neus://missing.com/file", "/tmp/store");
    } catch (e: any) {
      errorCaught = true;
      expect(e.message).toBe("ProcessExited: 1");
    }

    expect(errorCaught).toBe(true);
    expect(resolveTxtSpy).toHaveBeenCalledWith("_neusnet.missing.com");
    expect(fetchSpy).not.toHaveBeenCalled();

    exitSpy.mockRestore();
  });
});
