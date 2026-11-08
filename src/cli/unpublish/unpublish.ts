import { join } from "path";
import { MANIFEST_FILENAME } from "../../core/constants";
import { canonicalStringify, createManifest, loadManifest } from "../../core/manifest";
import { unpublishPath } from "../../core/unpublish";
import { resolveIdentity } from "../../core/utils/id";
import { resolvePrivateKey } from "../../core/utils/keys";
import { normalizePath, stripBucketPrefix } from "../../core/utils/paths";
import { brand, fail, paint, warn } from "../utils/style";

/**
 * Unpublish a resource from the Neusnet node.
 * Supports files and entire directory trees.
 *
 * @param virtualLocation - The virtual path of the resource to remove (e.g. docs/readme.md).
 * @param storageRoot - The root directory of the Neusnet storage.
 * @param options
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
  const { domain, isFallback } = await resolveIdentity(resolveOptions);
  if (isFallback) warn(`No domain set: unpublishing from "${domain}". Set --domain or NEUS_DOMAIN for another domain.`);
  const privateKey = await resolvePrivateKey(resolveOptions);
  const normalizedPath = normalizePath(virtualLocation);

  console.log(`\n${paint("red", `🗑️  Unpublishing ${normalizedPath}`)}`);

  // 1. Load Manifest
  const manifestPath = join(storageRoot, MANIFEST_FILENAME);
  const manifest = await loadManifest(manifestPath, domain);
  if (!manifest) throw new Error("Manifest not found. Ensure the storage root is correct.");

  // 2. Find specific bucket (Longest Prefix Match)
  const sortedBuckets = [...manifest.content.buckets].sort((a, b) => b.path.length - a.path.length);
  const bucketIndexInManifest = sortedBuckets.findIndex(b => {
    const bPath = normalizePath(b.path);
    return bPath === "" || normalizedPath.startsWith(bPath);
  });

  if (bucketIndexInManifest === -1) {
    fail(`Path not found in any bucket: ${virtualLocation}`);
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
    console.log(`${paint("dim", "└── ")}${brand(`📦 Removing entire bucket [${bucket.id}]`)}`);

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
          const status = ` ${paint("red", "[pruned]")}`;
          const name = event.type === "directory" ? `${event.name}/` : event.name;
          const label = event.type === "directory" ? brand(`${icon} ${name}`) : `${icon} ${name}`;
          console.log(`${paint("dim", `${event.indent}${marker}`)}${label}${status}`);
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
          const status = ` ${paint("red", "[pruned]")}`;
          const name = event.type === "directory" ? `${event.name}/` : event.name;
          const label = event.type === "directory" ? brand(`${icon} ${name}`) : `${icon} ${name}`;

          console.log(`${paint("dim", `${event.indent}${marker}`)}${label}${status}`);
        }
      }
    );

    if (!result.modified) {
      console.warn("");
      warn(`Resource not found: ${virtualLocation}`);
      return false;
    }

    // Register detached candidates in the orphan ledger
    if (result.candidates.length > 0) {
      await gc.registerCandidates(result.candidates);
    }

    // Update bucket pointer (even if empty, keep the bucket 'skeleton' in manifest)
    const bInManifest = manifest.content.buckets.find(b => b.id === bucket.id);
    if (bInManifest) {
      bInManifest.index_hash = result.hash!;
      bInManifest.total_size = result.size;
      bInManifest.file_count = result.count;
      bInManifest.updated = new Date().toISOString();
    }
  }

  // 4. Regenerate and Sign Manifest
  const bucketPointers = manifest.content.buckets;
  const newManifest = createManifest(domain, bucketPointers, privateKey);
  await Bun.write(manifestPath, canonicalStringify(newManifest));

  console.log(`\n✨ Successfully removed ${virtualLocation} from manifest.`);
  return true;
}
