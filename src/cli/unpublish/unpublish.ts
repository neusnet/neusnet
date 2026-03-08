import { join } from "path";
import { canonicalStringify, createManifest, loadManifest } from "../../core/manifest";
import { unpublishPath } from "../../core/unpublish";
import { resolveIdentity } from "../../core/utils/id";
import { resolvePrivateKey } from "../../core/utils/keys";
import { normalizePath, stripBucketPrefix } from "../../core/utils/paths";

/**
 * Unpublish a resource from the Neusnet node.
 * Supports files and entire directory trees.
 *
 * @param virtualLocation - The virtual path of the resource to remove (e.g. docs/readme.md).
 * @param storageRoot - The root directory of the Neusnet storage.
 */
export async function unpublishAction(
  virtualLocation: string,
  storageRoot: string,
  options: {
    domain?: string;
    key?: string;
  } = {}
): Promise<boolean> {
  const resolveOptions = { ...options, storageRoot };
  const domain = await resolveIdentity(resolveOptions);
  const privateKey = await resolvePrivateKey(resolveOptions);
  const normalizedPath = normalizePath(virtualLocation);

  const teal = "\x1b[38;5;30m";
  const reset = "\x1b[0m";
  const dim = "\x1b[2m";
  const red = "\x1b[31m";

  console.log(`\n${red}🗑️  Unpublishing ${normalizedPath}${reset}`);

  // 1. Load Manifest
  const manifestPath = join(storageRoot, "neusnet.manifest.json");
  const manifest = await loadManifest(manifestPath, domain);
  if (!manifest) throw new Error("Manifest not found. Ensure the storage root is correct.");

  // 2. Find specific bucket (Longest Prefix Match)
  const sortedBuckets = [...manifest.content.buckets].sort((a, b) => b.path.length - a.path.length);
  const bucketIndexInManifest = sortedBuckets.findIndex(b => {
    const bPath = normalizePath(b.path);
    return bPath === "" || normalizedPath.startsWith(bPath);
  });

  if (bucketIndexInManifest === -1) {
    console.error(`❌ Path not found in any bucket: ${virtualLocation}`);
    return false;
  }

  const bucket = sortedBuckets[bucketIndexInManifest]!;

  // 3. Prepare path parts for recursion
  const pathParts = stripBucketPrefix(normalizedPath, bucket.path)
    .split("/")
    .filter(p => p !== "");

  const { GarbageCollector } = await import("../../core/gc");
  const gc = new GarbageCollector(storageRoot);

  if (pathParts.length === 0) {
    // Edge Case: Unpublishing the bucket root itself.
    console.log(`${dim}└── ${reset}${teal}📦 Removing entire bucket [${bucket.id}]${reset}`);

    // Recursive walk of the entire bucket
    const { collectOrphanCandidates } = await import("../../core/gc");
    const allCandidates = await collectOrphanCandidates(
      bucket.index_hash,
      storageRoot,
      bucket.path, // Use bucket path as starting virtual path
      {
        onProgress: (event) => {
          const marker = event.isLast ? "└── " : "├── ";
          const icon = event.type === "directory" ? "📁" : "📄";
          const status = ` ${red}[pruned]${reset}`;
          const color = event.type === "directory" ? teal : "";
          const name = event.type === "directory" ? `${event.name}/` : event.name;
          console.log(`${dim}${event.indent}${marker}${reset}${color}${icon} ${name}${reset}${status}`);
        }
      }
    );

    if (allCandidates.length > 0) {
      await gc.registerCandidates(allCandidates);
    }

    manifest.content.buckets = manifest.content.buckets.filter(b => b.id !== bucket.id);
  } else {
    // Recursive Pruning with Premium Trail
    const result = await unpublishPath(
      bucket.index_hash,
      pathParts,
      storageRoot,
      bucket.id,
      bucket.path,
      {
        onProgress: (event) => {
          const marker = event.isLast ? "└── " : "├── ";
          const icon = event.type === "directory" ? "📁" : "📄";
          const status = ` ${red}[pruned]${reset}`;
          const color = event.type === "directory" ? teal : "";
          const name = event.type === "directory" ? `${event.name}/` : event.name;

          console.log(`${dim}${event.indent}${marker}${reset}${color}${icon} ${name}${reset}${status}`);
        }
      }
    );

    if (!result.modified) {
      console.warn(`\n⚠️  Resource not found: ${virtualLocation}`);
      return false;
    }

    // Register detached candidates in the orphan ledger
    if (result.candidates.length > 0) {
      await gc.registerCandidates(result.candidates);
    }

    if (result.hash === null) {
      // Index became empty, remove bucket
      console.log(`${dim}└── ${reset}${teal}📦 Bucket [${bucket.id}] became empty, removing.${reset}`);
      manifest.content.buckets = manifest.content.buckets.filter(b => b.id !== bucket.id);
    } else {
      // Update bucket pointer
      const bInManifest = manifest.content.buckets.find(b => b.id === bucket.id);
      if (bInManifest) {
        bInManifest.index_hash = result.hash;
        bInManifest.total_size = result.size;
        bInManifest.file_count = result.count;
        bInManifest.updated = new Date().toISOString();
      }
    }
  }

  // 4. Regenerate and Sign Manifest
  const bucketPointers = manifest.content.buckets;
  const newManifest = createManifest(domain, bucketPointers, privateKey);
  await Bun.write(manifestPath, canonicalStringify(newManifest));

  console.log(`\n✨ Successfully removed ${virtualLocation} from manifest.`);
  return true;
}
