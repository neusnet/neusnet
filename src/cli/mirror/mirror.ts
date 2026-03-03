import { resolveTxt } from "dns/promises";
import { fetchAndVerifyManifest, saveMirroredManifest, syncBucket } from "../../core/mirror";
import { updateSubscription } from "../../core/subscription";
import { ParticipationMode } from "../../types";
import { vfsAction } from "../vfs/vfs";

export async function mirrorAction(
  domain: string,
  storageRoot: string,
  options: { peer?: string, key?: string, skipVerify?: boolean, bucket?: string, at?: string }
) {
  // 1. Resolve Remote Address (Default to domain if no peer specified)
  const peer = options.peer || domain;
  let remoteUrl = peer;
  if (!peer.startsWith("http")) {
    remoteUrl = peer.includes(":") ? `http://${peer}` : `http://${peer}:22123`;
  }

  console.log(`📡 Mirroring domain: ${domain} via ${remoteUrl}...`);

  // 2. Resolve Public Key
  let publicKey: Uint8Array | undefined;

  if (options.skipVerify) {
    console.log(`⚠️  WARNING: Skipping signature verification. Identity for ${domain} is UNVERIFIED.`);
  } else if (options.key) {
    console.log(`🛡️  Using manually provided identity key.`);
    publicKey = new Uint8Array(Buffer.from(options.key, 'hex'));
  } else {
    // DNS-based resolution: Intended for scenarios beyond local simulation.
    console.log(`🔍 Resolving identity via DNS...`);
    try {
      const records = await resolveTxt(`_neusnet.${domain}`);
      const keyRecord = records.flat().find(r => r.startsWith("v=neus1; k="));
      if (!keyRecord) throw new Error("No identity record found.");

      const keyHex = keyRecord.split("k=")[1];
      if (!keyHex) throw new Error("Invalid identity record format.");

      publicKey = Buffer.from(keyHex, 'hex');
    } catch (err) {
      console.error(`❌ Could not resolve identity for ${domain}. Use --key <hex> for local testing or --skip-verify to bypass.`);
      process.exit(1);
    }
  }

  try {
    // 3. Fetch & Verify Manifest
    const manifest = await fetchAndVerifyManifest(domain, remoteUrl, publicKey, { skipVerify: options.skipVerify });
    if (options.skipVerify) {
      console.log(`⏩ Manifest loaded for ${domain} (verification skipped)`);
    } else {
      console.log(`✅ Manifest verified for ${domain}`);
    }

    // 4. Update Subscription Ledger (Intent)
    const subscriptionBuckets: Record<string, { participation: ParticipationMode, target_path?: string }> = {};
    for (const bucket of manifest.content.buckets) {
      if (!options.bucket || bucket.id === options.bucket) {
        subscriptionBuckets[bucket.id] = {
          participation: ParticipationMode.LOCAL,
          target_path: options.at || undefined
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
    let totalSynced = 0;
    let totalAnnounced = 0;

    for (const bucket of manifest.content.buckets) {
      // 1. Bucket Filtering: If a bucket is specified, skip non-matching buckets
      if (options.bucket && bucket.id !== options.bucket) {
        continue;
      }

      // 2. Sub-Path Preparation:
      const targetSubPath = options.at || undefined;

      if (targetSubPath) {
        console.log(`🪣  Syncing bucket: ${bucket.id} (Partial Path: ${targetSubPath})`);
      } else {
        console.log(`🪣  Syncing bucket: ${bucket.id} (${bucket.path || "/"})`);
      }

      const { synced, total } = await syncBucket(bucket, remoteUrl, storageRoot, { targetPath: targetSubPath });
      totalSynced += synced;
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
    console.error(`\n❌ Mirror failed:`, (err as Error).message);
    process.exit(1);
  }
}
