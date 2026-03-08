import { existsSync } from "fs";
import { join } from "path";
import { expandTilde } from "../../core/config";
import { ORPHANS_FILENAME } from "../../core/constants";
import { GarbageCollector } from "../../core/gc";
import { formatBytes } from "../../core/utils/format";

/**
 * CLI Action for Protocol State Reconciliation (Garbage Collection)
 */
export async function gcAction(options: {
  storage: string;
  dryRun?: boolean;
  prune?: boolean;
  allowIncomplete?: boolean;
}) {
  const storageRoot = expandTilde(options.storage);
  const gc = new GarbageCollector(storageRoot);

  const teal = "\x1b[38;5;30m";
  const reset = "\x1b[0m";
  const yellow = "\x1b[33m";
  const red = "\x1b[31m";
  const bold = "\x1b[1m";

  // 1. Banner & Storage context
  console.log(`${teal}${bold}🗑️ Neusnet Garbage Collector${reset}`);
  console.log(`Pool: ${storageRoot}`);
  console.log("-----------------------------------------");

  // 2. Discovery & Safety
  let ledgerExists = existsSync(join(storageRoot, ORPHANS_FILENAME));
  const isPruning = options.prune || options.dryRun;

  if (isPruning && ledgerExists) {
    console.log(`${yellow}${bold}📜 Ledger Mode:${reset} Using pre-audited orphans list.`);
  } else {
    // 2. Discovery
    process.stdout.write("🔍 Discovering live hashes... ");
    const count = await gc.collectLiveHashes();
    console.log(`${count} hashes tracked.`);

    // 3. Safety check
    if (!gc.isComplete) {
      console.log(`${yellow}⚠️ Warning: Merkle-DAG is incomplete (missing structural nodes).${reset}`);

      // Per protocol safety: Block pruning if incomplete unless overridden
      if (options.prune && !options.allowIncomplete) {
        console.log(`${red}❌ Safety Block: Cannot safely prune an incomplete pool.${reset}`);
        console.log(`Use --allow-incomplete to override (DANGEROUS).`);
        return;
      }
    }
  }

  // 4. Action (USE AWAIT INSTEAD OF .THEN)
  const actionLabel = options.prune ? "Pruning" : (options.dryRun ? "Simulating" : "Auditing");
  process.stdout.write(`🧹 ${actionLabel} physical pool... `);
  const result = await gc.reconcile({ prune: options.prune, dryRun: options.dryRun });
  console.log("Done.");

  // 5. Final Report
  const bytesFormatted = formatBytes(result.bytesReclaimable);
  console.log(`\n${teal}${bold}   Garbage Collection Report${reset}`);
  console.log(`   -----------------------------------------`);
  console.log(`   Live Hashes:       ${result.liveHashes}`);
  console.log(`   Orphans Found:     ${result.orphansFound}`);
  console.log(`   Bytes Reclaimable: ${bytesFormatted}`);
  if (options.prune) {
    console.log(`${teal}   Files Deleted:     ${result.filesDeleted}${reset}`);
    console.log(`\n✨ Pool is now synchronized with protocol state.`);
  } else {
    console.log(`\nAudit complete. Orphan ledger saved to:`);
    console.log(`${yellow}${join(storageRoot, ORPHANS_FILENAME)}${reset}`);
    console.log(`\n${bold}Hint:${reset} Small orphans are usually stale Directory Indices ("Protocol Ghosts").`);
    console.log(`They are safe to prune; they are just immutable footprints of previous edits.`);
  }
}
