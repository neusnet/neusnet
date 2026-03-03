import { Logger } from "../../core/logger";
import { removeMirroredData } from "../../core/mirror";
import { removeSubscription } from "../../core/subscription";

const log = new Logger("cli:unmirror");

export async function unmirrorAction(
  domain: string,
  storageRoot: string
) {
  console.log(`📡 Unmirroring domain: ${domain}...`);

  try {
    // 1. Remove from Subscription Ledger (Intent)
    console.log(`📝 Removing subscription intent for ${domain}...`);
    await removeSubscription(storageRoot, domain);

    // 2. Remove Mirrored Data (State: manifest + virtual VFS)
    console.log(`🗑️  Cleaning up mirrored manifest and virtual tree...`);
    await removeMirroredData(domain, storageRoot);

    console.log(`\n✅ Unmirroring successful! Node no longer hosting: ${domain}`);
    console.log(`💡 To reclaim physical storage space, run: 'neus gc'`);

  } catch (err) {
    console.error(`\n❌ Unmirror failed:`, (err as Error).message);
    process.exit(1);
  }
}
