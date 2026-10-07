import { existsSync } from "fs";
import { join } from "path";
import { expandTilde } from "../../core/config";
import { ORPHANS_FILENAME } from "../../core/constants";
import { GarbageCollector } from "../../core/gc";
import { formatBytes } from "../../core/utils/format";
import { brand, fail, paint, warn } from "../utils/style";

/**
 * CLI Action for Protocol State Reconciliation (Garbage Collection)
 */
export async function gcAction(options: {
  storage: string;
  dryRun?: boolean;
  prune?: boolean;
  trust?: boolean;
  allowIncomplete?: boolean;
}) {
  const storageRoot = expandTilde(options.storage);
  const gc = new GarbageCollector(storageRoot);

  // 1. Banner & Storage context
  console.log(paint(["cyan", "bold"], "🗑️ Neusnet Garbage Collector"));
  console.log(`Pool: ${storageRoot}`);
  console.log("-----------------------------------------");

  // 2. State Sensing & Discovery
  let ledgerExists = existsSync(join(storageRoot, ORPHANS_FILENAME));
  const ledgerPath = join(storageRoot, ORPHANS_FILENAME);
  let isStale = false;
  let ledgerGenerated = 0;
  let hasCandidates = false;

  if (ledgerExists) {
    try {
      const data = await Bun.file(ledgerPath).json();
      ledgerGenerated = new Date(data.generated).getTime();
      hasCandidates = (data.candidates && data.candidates.length > 0);

      const manifestPaths = await gc.getManifestPaths();
      for (const path of manifestPaths) {
        const stats = await Bun.file(path).stat();
        if (stats.mtime.getTime() > ledgerGenerated) {
          isStale = true;
          break;
        }
      }
    } catch (e) {
      isStale = true;
    }
  }

  const isPruning = options.prune || options.dryRun;

  // ZERO-LOOKUP LOGIC:
  // If user explicitly asks to --trust the ledger, skip EVERYTHING.
  // Only skip discovery if the ledger is fresh AND contains no un-verified candidates.
  const skipDiscovery = options.trust || (ledgerExists && !isStale && !hasCandidates && isPruning);

  if (!skipDiscovery) {
    process.stdout.write("🔍 Discovering live hashes... ");
    await gc.collectLiveHashes((c) => {
      process.stdout.write(`\r🔍 Discovering live hashes... ${c} tracked`);
    });
    console.log("");

    if (!gc.isComplete) {
      warn("Warning: Merkle-DAG is incomplete.");
      if (options.prune && !options.allowIncomplete) {
        fail("Safety Block: Cannot safely prune an incomplete pool.");
        return;
      }
    }
  } else {
    if (options.trust) {
      console.log(`${paint(["yellow", "bold"], "🛡️ Trusted Mode:")} Relying entirely on existing ledger.`);
    } else {
      console.log("🔍 State is fresh. Ready.");
    }
  }

  // 4. Action
  const actionLabel = options.prune ? "Pruning" : (options.dryRun ? "Simulating" : "Auditing");
  process.stdout.write(`🧹 ${actionLabel} physical pool... `);
  const result = await gc.reconcile({
    prune: options.prune,
    dryRun: options.dryRun,
    trust: options.trust
  });
  console.log("Done.");

  // 5. Final Report
  const bytesFormatted = formatBytes(result.bytesReclaimable);
  console.log(`\n${paint(["cyan", "bold"], "   Garbage Collection Report")}`);
  console.log(`   -----------------------------------------`);
  console.log(`   Live Hashes:       ${result.liveHashes}`);
  console.log(`   Orphans Found:     ${result.orphansFound}`);
  console.log(`   Bytes Reclaimable: ${bytesFormatted}`);

  // Preview orphans if not pruning
  if (!options.prune && result.orphans && result.orphans.length > 0) {
    console.log(`\n   ${paint("bold", "Orphan Preview:")}`);
    const limit = 15;
    const preview = result.orphans.slice(0, limit);
    for (const orphan of preview) {
      const sizeStr = formatBytes(orphan.size).padStart(10);
      const namePart = orphan.name ? `  ${paint("dim", `(${orphan.name})`)}` : "";
      console.log(`   ${brand(sizeStr)}  ${orphan.hash}${namePart}`);
    }
    if (result.orphans.length > limit) {
      console.log(`   ... and ${result.orphans.length - limit} more orphans.`);
    }
  }

  if (options.prune) {
    console.log(brand(`   Files Deleted:     ${result.filesDeleted}`));
    console.log(`\n✨ Pool is now synchronized with protocol state.`);
  } else {
    const action = options.dryRun ? "Dry run" : "Audit";
    console.log(`\n${action} complete. Orphan ledger saved to:`);
    console.log(paint("yellow", join(storageRoot, ORPHANS_FILENAME)));
    console.log(`\n${paint("bold", "Hint:")} Small orphans are usually stale Directory Indices ("Protocol Ghosts").`);
    console.log(`They are safe to prune; they are just immutable footprints of previous edits.`);
  }
}
