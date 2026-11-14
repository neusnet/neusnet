import { join } from "path";
import { MANIFEST_FILENAME } from "../../core/constants";
import { parsePublicKeyHex, resolveDomainKey } from "../../core/keys";
import { loadManifest } from "../../core/manifest";
import { appendMetricsRow, startMemorySampler } from "../../core/metrics";
import { fetchAndVerifyManifest, saveMirroredManifest, syncBucket } from "../../core/mirror";
import { updateSubscription } from "../../core/subscription";
import { normalizePath, stripBucketPrefix } from "../../core/utils/paths";
import { isPlaintextRemote, resolvePeerOrigin } from "../../core/utils/peer";
import { ParticipationMode, type Manifest } from "../../types";
import { renderProgressBar } from "../utils/cli";
import { vfsAction } from "../vfs/vfs";
import { fail, success, warn } from "../utils/style";

export async function mirrorAction(
  domain: string,
  storageRoot: string,
  options: { peer?: string | string[], key?: string, skipVerify?: boolean, at?: string, allowRollback?: boolean }
) {
  // 0. Metrics: one CSV row per run when NEUS_METRICS names a file, also on failure
  const sampler = process.env.NEUS_METRICS ? startMemorySampler() : undefined;
  let totalSynced = 0;
  let totalBytes = 0;
  const recordMetrics = (status: "ok" | "fail") =>
    writeMetricsRow(sampler, { domain, status, blobs: totalSynced, bytes: totalBytes });

  // 1. Resolve Remote Addresses (Default to the domain itself, over TLS, if no peer specified), tried in order
  const peers = [options.peer ?? []].flat();
  const remoteUrls = (peers.length > 0 ? peers : [`neus://${domain}`]).map(resolvePeerOrigin);
  for (const url of remoteUrls) {
    if (isPlaintextRemote(url)) warn(`Peer ${url} is plain http: everything sent to and from it is readable on the network. Use neus://<host> for TLS.`);
  }

  console.log(`📡 Mirroring domain: ${domain} via ${remoteUrls.join(", ")}...`);

  // 2. Resolve Public Key
  let publicKey: Uint8Array | undefined;

  if (options.skipVerify) {
    warn(`WARNING: Skipping signature verification. Identity for ${domain} is UNVERIFIED.`);
  } else {
    try {
      if (options.key) {
        console.log(`🛡️  Using manually provided identity key.`);
        publicKey = parsePublicKeyHex(options.key);
      } else {
        console.log(`🔍 Resolving identity via DNS...`);
        publicKey = await resolveDomainKey(domain);
      }
    } catch (err) {
      fail(`Could not resolve identity for ${domain}: ${(err as Error).message} Use --key <hex> for local testing or --skip-verify to bypass.`);
      await recordMetrics("fail");
      process.exit(1);
    }
  }

  try {
    // 3. Fetch & Verify Manifest
    const manifest = await fetchManifestFromPeers(domain, remoteUrls, publicKey, options.skipVerify);
    if (options.skipVerify) {
      console.log(`⏩ Manifest loaded for ${domain} (verification skipped)`);
    } else {
      success(`Manifest verified for ${domain}`);
    }

    // 3b. Rollback Check: refuse a manifest older than the saved copy
    await checkRollback(manifest, storageRoot, options.allowRollback);

    let targetBucketId: string | undefined;
    let targetSubPath: string | undefined;

    if (options.at) {
      const normalizedPath = normalizePath(options.at);
      const sortedBuckets = [...manifest.content.buckets].sort((a, b) => b.path.length - a.path.length);

      const bucket = sortedBuckets.find(b => {
        const bucketPath = normalizePath(b.path);
        return bucketPath === "" || normalizedPath === bucketPath || normalizedPath.startsWith(bucketPath + "/");
      });

      if (!bucket) {
        throw new Error(`Virtual path '${options.at}' does not match any bucket in the manifest.`);
      }

      targetBucketId = bucket.id;
      const stripped = stripBucketPrefix(normalizedPath, bucket.path);
      targetSubPath = stripped === "" ? undefined : stripped;
    }

    // 4. Update Subscription Ledger (Intent)
    const subscriptionBuckets: Record<string, { participation: ParticipationMode, target_path?: string }> = {};
    for (const bucket of manifest.content.buckets) {
      if (!targetBucketId || bucket.id === targetBucketId) {
        subscriptionBuckets[bucket.id] = {
          participation: ParticipationMode.LOCAL,
          target_path: targetBucketId && bucket.id === targetBucketId ? targetSubPath : undefined
        };
      }
    }

    await updateSubscription(storageRoot, manifest.domain, {
      last_checked: new Date().toISOString(),
      buckets: subscriptionBuckets
    });

    // 5. Save Manifest to Mirror Segment (State)
    await saveMirroredManifest(storageRoot, manifest);

    // 6. Sync Buckets (The "Bits")
    let totalAnnounced = 0;

    for (const bucket of manifest.content.buckets) {
      // 1. Bucket Filtering: If a bucket is specified, skip non-matching buckets
      if (targetBucketId && bucket.id !== targetBucketId) {
        continue;
      }

      // 2. Sub-Path Preparation:
      const syncSubPath = targetBucketId && bucket.id === targetBucketId ? targetSubPath : undefined;

      if (syncSubPath) {
        console.log(`🪣  Syncing bucket: ${bucket.id} (Partial Path: ${syncSubPath})`);
      } else {
        console.log(`🪣  Syncing bucket: ${bucket.id} (${bucket.path || "/"})`);
      }

      const startTime = Date.now();
      const { synced, total, bytes } = await syncBucket(domain, bucket, remoteUrls, storageRoot, {
        targetPath: syncSubPath,
        onProgress: (p, bytesDone) => renderProgressBar(p, startTime, bytesDone)
      });
      process.stdout.write("\r\x1b[K"); // Clear the line before the final summary
      totalSynced += synced;
      totalBytes += bytes;
      totalAnnounced += total;

      // Update progress in the ledger after each bucket finish
      await updateSubscription(storageRoot, manifest.domain, {
        synced_count: totalSynced,
        total_count: totalAnnounced
      });
      console.log(`   ✨ Synced ${synced} new blobs (${total} explored).`);
    }

    // 7. Update VFS (Atomic State Update)
    console.log(`🌉 Rebuilding virtual filesystem...`);
    await vfsAction({ storageRoot, mirror: manifest.domain });

    console.log(`\n🎉 Mirroring complete! Data available in: ${storageRoot}/mirror/${manifest.domain}/virtual/`);

  } catch (err) {
    console.error("");
    fail(`Mirror failed: ${(err as Error).message}`);
    await recordMetrics("fail");
    process.exit(1);
  }

  await recordMetrics("ok");
}

/**
 * Stops the sampler and appends the run's row to NEUS_METRICS.
 * A failed write only warns: it must not change the sync's outcome.
 */
async function writeMetricsRow(
  sampler: ReturnType<typeof startMemorySampler> | undefined,
  run: { domain: string, status: "ok" | "fail", blobs: number, bytes: number }
) {
  if (!sampler) return;
  const { durationMs, peakHeap, peakRss } = sampler.stop();
  try {
    await appendMetricsRow(process.env.NEUS_METRICS!, {
      domain: run.domain,
      status: run.status,
      duration_ms: Math.round(durationMs),
      peak_heap_bytes: peakHeap,
      peak_rss_bytes: peakRss,
      blobs_synced: run.blobs,
      bytes_synced: run.bytes
    });
  } catch (err) {
    warn(`Could not write metrics to ${process.env.NEUS_METRICS}: ${(err as Error).message}`);
  }
}

/**
 * Compares the signed `updated` date of the incoming manifest with the saved copy.
 * `updated` rather than `timestamp`: the latter has 1-second resolution.
 * Throws on an older manifest unless allowed; no saved copy means a first sync.
 */
async function checkRollback(manifest: Manifest, storageRoot: string, allowRollback?: boolean) {
  const saved = await loadManifest(join(storageRoot, "mirror", manifest.domain, MANIFEST_FILENAME), manifest.domain);
  if (!saved) return;

  const incoming = Date.parse(manifest.content.metadata.updated);
  const local = Date.parse(saved.content.metadata.updated);

  if (incoming < local) {
    const message = `peer offers manifest from ${manifest.content.metadata.updated}, local copy is from ${saved.content.metadata.updated}.`;
    if (!allowRollback) {
      throw new Error(`Rollback detected: ${message} Use --allow-rollback to accept.`);
    }
    warn(`Rollback accepted (--allow-rollback): ${message}`);
  } else if (incoming === local) {
    success(`Manifest for ${manifest.domain} already up to date`);
  }
}

/**
 * Tries each peer in order. A connection error, an HTTP error and a failed
 * verification all move on to the next peer: a bad manifest is as good as none.
 */
async function fetchManifestFromPeers(
  domain: string,
  remoteUrls: string[],
  publicKey: Uint8Array | undefined,
  skipVerify?: boolean
) {
  const errors: string[] = [];
  for (const remoteUrl of remoteUrls) {
    try {
      return await fetchAndVerifyManifest(domain, remoteUrl, publicKey, { skipVerify });
    } catch (err) {
      errors.push(`${remoteUrl}: ${(err as Error).message}`);
    }
  }
  if (errors.length === 1) throw new Error(errors[0]);
  throw new Error(`No peer provided a valid manifest for ${domain}:\n  ${errors.join("\n  ")}`);
}
