import { getPublicKey } from "../../core/keys";
import { publishObject } from "../../core/publish";
import { getIgnoreList } from "../../core/utils/files";
import { resolveIdentity } from "../../core/utils/id";
import { resolvePrivateKey } from "../../core/utils/keys";
import { joinProtocolPaths, normalizePath } from "../../core/utils/paths";

/**
 * The main entry point for the publish action.
 */
export async function publishAction(
  objectPath: string,
  options: {
    bucket: string,
    path: string,
    storageRoot: string,
    domain?: string;
    key?: string;
    root?: boolean;
  }
): Promise<void> {
  // 1. Resolve Identity
  const domain = await resolveIdentity(options);
  const privateKey = await resolvePrivateKey(options);
  const publicKey = getPublicKey(privateKey);
  const publicKeyHex = Buffer.from(publicKey).toString('hex');
  const ignoreList = await getIgnoreList();

  // 2. Resolve Path Logic
  const bucketId = options.bucket || "root";
  const isRootMount = options.root || bucketId === "root";
  const manifestPathBase = isRootMount ? "" : bucketId;
  const subPath = normalizePath(options.path);
  const fullPath = joinProtocolPaths(manifestPathBase, subPath);

  console.log(`📡 Identity: ${domain}`);
  console.log(`🔑 Signing with Key: ${publicKeyHex}`);

  const teal = "\x1b[38;5;30m";
  const reset = "\x1b[0m";
  const green = "\x1b[32m";

  // 3. CORE PUBLISH: Merkle-DAG assembly and Manifest update
  console.log(`\n${teal}📦 Ingesting object: ${objectPath}${reset}`);

  const stats = await Bun.file(objectPath).stat();
  const objectType = stats.isDirectory() ? "directory" : "file";

  const result = await publishObject(objectPath, objectType, {
    domain,
    privateKey,
    storageRoot: options.storageRoot,
    bucketId,
    virtualPath: fullPath,
    bucketPath: manifestPathBase,
    relativeSubPath: subPath,
    ignoreList,
    onProgress: (event) => {
      const dim = "\x1b[2m";
      const marker = event.isLast ? "└── " : "├── ";
      const icon = event.type === "directory" ? "📁" : "📄";
      const color = event.type === "directory" ? teal : "";

      let displayName = event.type === "directory" ? `${event.name}/` : event.name;

      // Truncate long filenames based on terminal width to prevent line wrapping issues with \r
      if (event.type === "file") {
        const cols = process.stdout.columns || 80;
        const progressLen = 30; // Max expected length for "   ⏳ 100% (9999.9/9999.9 MB) [✓]"
        const overhead = event.indent.length + 4 + 3 + progressLen; // indent + pointer + icon + spaces

        if (displayName.length + overhead > cols) {
          const allowed = Math.max(5, cols - overhead - 3);
          displayName = displayName.substring(0, allowed) + "...";
        }
      }

      if (event.status === "discovered") {
        if (event.type === "directory") {
          console.log(`${dim}${event.indent}${marker}${reset}${color}${icon} ${displayName}${reset}`);
        } else {
          // Print base tree leaf, but no newline yet (wait for processing/stored)
          process.stdout.write(`\r\x1b[K${dim}${event.indent}${marker}${reset}${icon} ${displayName}`);
        }
      } else if (event.status === "processing" && event.type === "file") {
        const percent = event.totalBytes ? Math.floor((event.bytesDone! / event.totalBytes) * 100) : 0;
        const mbDone = (event.bytesDone! / (1024 * 1024)).toFixed(1);
        const mbTotal = (event.totalBytes! / (1024 * 1024)).toFixed(1);

        // Rewrite the entire line to keep the tree structure intact while appending the animated progress
        process.stdout.write(`\r\x1b[K${dim}${event.indent}${marker}${reset}${icon} ${displayName}   ⏳ ${percent}% (${mbDone}/${mbTotal} MB)`);
      } else if (event.status === "stored" && event.type === "file") {
        // Final rewrite to lock in the success mark
        process.stdout.write(`\r\x1b[K${dim}${event.indent}${marker}${reset}${icon} ${displayName} ${green}[✓]${reset}\n`);
      }
    }
  });

  console.log(`\n ${green}✅ Successfully published to ${result.manifestPath}${reset}`);
}
