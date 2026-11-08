import { existsSync } from "fs";
import { join } from "path";
import { MANIFEST_FILENAME } from "../../core/constants";
import { calculateFileHash, sanitizeHash } from "../../core/hash";
import { parsePublicKeyHex, verifySignature } from "../../core/keys";
import { canonicalStringify, loadManifest } from "../../core/manifest";
import { getPoolPath, loadBucketIndex } from "../../core/storage";
import { joinProtocolPaths } from "../../core/utils/paths";
import { yieldEvery } from "../../core/utils/yield";
import type { Bucket, Manifest } from "../../types";
import { fail, success } from "../utils/style";

type BlobStatus = "ok" | "missing" | "corrupt";

interface VerifyReport {
  checked: number;
  ok: number;
  missing: number;
  corrupt: number;
  bad: { status: Exclude<BlobStatus, "ok">, hash: string, path: string, isIndex: boolean }[];
}

/**
 * Re-hashes every blob the saved manifest references, with no network access.
 * Exits 1 when the signature (with --key) fails or any blob is missing or corrupt.
 */
export async function verifyAction(
  domain: string,
  storageRoot: string,
  options: { key?: string } = {}
) {
  const manifest = await findManifest(domain, storageRoot);
  if (!manifest) {
    fail(`No saved manifest for ${domain} in ${storageRoot}. Mirror it first.`);
    process.exit(1);
  }

  console.log(`🔎 Verifying ${domain} offline...`);

  // Signature: re-checked only against a given key. Resolving it via DNS would be network.
  if (options.key) {
    let publicKey: Uint8Array;
    try {
      publicKey = parsePublicKeyHex(options.key);
    } catch (err) {
      fail((err as Error).message);
      process.exit(1);
    }

    const signatureBytes = Buffer.from(manifest.signature, "hex");
    if (!verifySignature(signatureBytes, canonicalStringify(manifest.content), publicKey)) {
      // The hashes below come from this manifest, so checking them would prove nothing
      fail(`Signature mismatch: the saved manifest for ${domain} was altered or signed by another key.`);
      process.exit(1);
    }
    success(`Signature valid for ${domain}`);
  } else {
    console.log(`ℹ️  Signature not re-checked: it was verified when the manifest was saved. Pass --key <hex> to re-check it offline.`);
  }

  const report: VerifyReport = { checked: 0, ok: 0, missing: 0, corrupt: 0, bad: [] };
  for (const bucket of manifest.content.buckets) {
    await verifyBucket(bucket, storageRoot, report);
  }

  console.log(`\n   Checked: ${report.checked}  OK: ${report.ok}  Missing: ${report.missing}  Corrupt: ${report.corrupt}`);

  if (report.bad.length === 0) {
    success(`${domain}: all intact`);
    return;
  }

  for (const { status, hash, path, isIndex } of report.bad) {
    const note = isIndex ? " (directory index, contents not checked)" : "";
    fail(`${status} ${hash} ${path}${note}`);
  }
  fail(`${domain}: ${report.bad.length} blob(s) missing or corrupt`);
  process.exit(1);
}

/**
 * The mirrored copy first; otherwise the node's own manifest, when it belongs to `domain`.
 */
async function findManifest(domain: string, storageRoot: string): Promise<Manifest | null> {
  const mirrored = await loadManifest(join(storageRoot, "mirror", domain, MANIFEST_FILENAME), domain);
  if (mirrored) return mirrored;

  const own = await loadManifest(join(storageRoot, MANIFEST_FILENAME), domain);
  return own?.domain === domain ? own : null;
}

/**
 * Walks a bucket's index tree with the same queue as `syncBucket`, without downloading.
 * A missing or corrupt directory index can't be trusted, so its children are skipped.
 */
async function verifyBucket(bucket: Bucket, storageRoot: string, report: VerifyReport) {
  const queue: { hash: string; path: string }[] = [{ hash: bucket.index_hash, path: bucket.path }];

  while (queue.length > 0) {
    const { hash, path } = queue.shift()!;

    if (!await record(hash, path || "/", true, storageRoot, report)) continue;

    const index = await loadBucketIndex(hash, storageRoot);
    for (const entry of index.entries) {
      const entryPath = joinProtocolPaths(path, entry.name);
      if (entry.type === "directory") {
        queue.push({ hash: entry.hash, path: entryPath });
      } else {
        await record(entry.hash, entryPath, false, storageRoot, report);
      }
    }
  }
}

/**
 * Checks one blob and adds it to the report. Returns true when it is intact.
 */
async function record(hash: string, path: string, isIndex: boolean, storageRoot: string, report: VerifyReport) {
  const status = await checkBlob(hash, storageRoot);
  report.checked++;
  report[status]++;
  if (status !== "ok") {
    report.bad.push({ status, hash: sanitizeHash(hash), path, isIndex });
  }

  // Yield to prevent event loop blocking
  await yieldEvery(report.checked);
  return status === "ok";
}

/**
 * Recomputes a pool blob's hash. `calculateFileHash` streams, so large files stay out of memory.
 */
async function checkBlob(hash: string, storageRoot: string): Promise<BlobStatus> {
  const poolPath = getPoolPath(hash, storageRoot);
  if (!existsSync(poolPath)) return "missing";
  return await calculateFileHash(poolPath) === sanitizeHash(hash) ? "ok" : "corrupt";
}
