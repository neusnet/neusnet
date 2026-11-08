import { getPublicKey } from "../../core/keys";
import { publishObject } from "../../core/publish";
import { getIgnoreList } from "../../core/utils/files";
import { resolveIdentity } from "../../core/utils/id";
import { resolvePrivateKey } from "../../core/utils/keys";
import { joinProtocolPaths, normalizePath } from "../../core/utils/paths";
import { brand, paint, success, symbols, warn } from "../utils/style";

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
  const { domain, isFallback } = await resolveIdentity(options);
  if (isFallback) {
    warn(`No domain set: publishing as "${domain}". Peers can't verify this content; set --domain or NEUS_DOMAIN (and its _neusnet TXT record) to make it verifiable.`);
  }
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

  // 3. CORE PUBLISH: Merkle-DAG assembly and Manifest update
  console.log(`\n${brand(`📦 Ingesting object: ${objectPath}`)}`);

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
      const marker = paint("dim", event.isLast ? "└── " : "├── ");
      const icon = event.type === "directory" ? "📁" : "📄";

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
          console.log(`${paint("dim", event.indent)}${marker}${brand(`${icon} ${displayName}`)}`);
        } else {
          // Print base tree leaf, but no newline yet (wait for processing/stored)
          process.stdout.write(`\r\x1b[K${paint("dim", event.indent)}${marker}${icon} ${displayName}`);
        }
      } else if (event.status === "processing" && event.type === "file") {
        const percent = event.totalBytes ? Math.floor((event.bytesDone! / event.totalBytes) * 100) : 0;
        const mbDone = (event.bytesDone! / (1024 * 1024)).toFixed(1);
        const mbTotal = (event.totalBytes! / (1024 * 1024)).toFixed(1);

        // Rewrite the entire line to keep the tree structure intact while appending the animated progress
        process.stdout.write(`\r\x1b[K${paint("dim", event.indent)}${marker}${icon} ${displayName}   ⏳ ${percent}% (${mbDone}/${mbTotal} MB)`);
      } else if (event.status === "stored" && event.type === "file") {
        // Final rewrite to lock in the success mark
        process.stdout.write(`\r\x1b[K${paint("dim", event.indent)}${marker}${icon} ${displayName} ${paint("green", `[${symbols.tick}]`)}\n`);
      }
    }
  });

  console.log("");
  success(`Successfully published to ${result.manifestPath}`);
}
