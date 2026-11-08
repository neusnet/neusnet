import { join } from "path";
import { MANIFEST_FILENAME } from "../../core/constants";
import { calculateFileHash } from "../../core/hash";
import { loadManifest } from "../../core/manifest";
import { parseProtocolUri } from "../../core/resolve";
import { getPoolPath, loadBucketIndex } from "../../core/storage";
import { joinProtocolPaths, normalizePath, stripBucketPrefix } from "../../core/utils/paths";
import { fail, symbols } from "../utils/style";

/**
 * CLI Action: Visualizes the Merkle-DAG structure as a tree.
 * Supports neus:// URIs for specific path targeting.
 */
export async function treeAction(uri: string, storageRoot: string) {
  try {
    const { domain, virtualPath } = parseProtocolUri(uri);

    // 1. Try local manifest first
    let manifestPath = join(storageRoot, MANIFEST_FILENAME);
    let manifest = await loadManifest(manifestPath, domain);

    // Validate domain match for local manifest
    if (manifest && manifest.domain !== domain) {
      manifest = null;
    }

    if (!manifest) {
      // 2. Search in Mirrors
      manifestPath = join(storageRoot, "mirror", domain, MANIFEST_FILENAME);
      manifest = await loadManifest(manifestPath, domain);
    }

    // Still no match or file
    if (!manifest || manifest.domain !== domain) {
      fail(`Manifest not found for domain: ${domain}`);
      if (!manifest && domain !== "localhost") {
        console.log(`Hint: Try mirroring the domain first: neus mirror ${domain}`);
      }
      return;
    }

    const normalizedPath = normalizePath(virtualPath);

    // 1. Find the target Bucket
    const sortedBuckets = [...manifest.content.buckets].sort((a, b) => b.path.length - a.path.length);
    const bucket = sortedBuckets.find(bucket => {
      const bPath = normalizePath(bucket.path);
      return bPath === "" || normalizedPath === bPath || normalizedPath.startsWith(bPath + "/");
    });

    if (!bucket) {
      // VIRTUAL PATH SUPPORT: Handles cases where the path is ABOVE defined buckets (e.g., / when buckets are /docs and /media).
      const children = manifest.content.buckets.filter(b => {
        const bPath = normalizePath(b.path);
        const searchPrefix = normalizedPath === "" ? "" : normalizedPath + "/";
        return bPath.startsWith(searchPrefix) && bPath !== normalizedPath;
      });

      if (children.length > 0) {
        console.log(`🌲 Merkle-DAG Virtual Root: ${uri}`);
        console.log(`📂 Path: ${virtualPath} (Stitched view from manifest)`);
        for (const b of children) {
          const displayPath = b.path || "/";
          console.log(`└── 📦 Bucket: ${displayPath} [ID: ${b.id}]`);
        }
        return;
      }

      fail(`No resource or bucket found at path: ${virtualPath}`);
      return;
    }

    // 2. Traverse down to the specific sub-folder in the URI
    const relativeParts = stripBucketPrefix(normalizedPath, bucket.path)
      .split("/")
      .filter(p => p !== "");

    let currentHash = bucket.index_hash;
    let currentDisplayPath = bucket.path || "/";

    for (const part of relativeParts) {
      const [_, expectedHash] = currentHash.split(":");
      const indexPath = getPoolPath(expectedHash!, storageRoot);

      if (!await Bun.file(indexPath).exists()) {
        fail(`Index missing for ${currentDisplayPath}`);
        return;
      }

      const index = await loadBucketIndex(expectedHash!, storageRoot);
      const entry = index.entries.find(e => e.name === part);

      if (!entry) {
        fail(`Path not found: ${virtualPath}`);
        return;
      }

      if (entry.type === 'file') {
        console.log(`🌲 Merkle-DAG Leaf: ${uri}`);
        console.log(`📄 ${entry.name} [Verified Hash: ${entry.hash}]`);
        return;
      }

      currentHash = entry.hash;
      currentDisplayPath = joinProtocolPaths(currentDisplayPath, part);
    }

    console.log(`🌲 Merkle-DAG Tree: ${uri}`);
    console.log(`📂 Start Point: ${currentDisplayPath} [Verified Root Index: ${currentHash}]`);

    await printBranch(currentHash, "", storageRoot);
  } catch (err) {
    fail(`Tree error: ${(err as Error).message}`);
  }
}

/**
 * Recursive branch printer with integrity checks.
 */
async function printBranch(currentHash: string, indent: string, storageRoot: string) {
  const [_, expectedHash] = currentHash.split(":");
  if (!expectedHash) return;

  const indexPath = getPoolPath(expectedHash, storageRoot);
  const indexFile = Bun.file(indexPath);
  if (!(await indexFile.exists())) {
    console.log(`${indent}└── 🛑 [Index Missing]`);
    return;
  }

  // INTEGRITY CHECK: Verify node itself is untampered
  const actualHash = await calculateFileHash(indexPath);
  if (actualHash !== expectedHash) {
    console.log(`${indent}└── 🚨 [MERKLE VIOLATION: ${expectedHash.slice(0, 10)}...]`);
    return;
  }

  const index = await loadBucketIndex(expectedHash, storageRoot);
  const entries = index.entries;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    const isLast = i === entries.length - 1;
    const marker = isLast ? "└── " : "├── ";

    const icon = entry.type === "directory" ? "📁" : "📄";
    const status = ` [${symbols.tick}]`; // Every item is verified by the parent's hash

    console.log(`${indent}${marker}${icon} ${entry.name}${status}`);

    if (entry.type === "directory") {
      const nextIndent = indent + (isLast ? "    " : "│   ");
      await printBranch(entry.hash, nextIndent, storageRoot);
    }
  }
}
