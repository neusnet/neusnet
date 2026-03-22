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
      const name = event.type === "directory" ? `${event.name}/` : event.name;
      const color = event.type === "directory" ? teal : "";

      if (event.status === "discovered") {
        if (event.type === "directory") {
          console.log(`${dim}${event.indent}${marker}${reset}${color}${icon} ${name}${reset}`);
        } else {
          process.stdout.write(`${dim}${event.indent}${marker}${reset}${icon} ${name}`);
        }
      } else if (event.status === "stored" && event.type === "file") {
        process.stdout.write(` ${green}[✓]${reset}\n`);
      }
    }
  });

  console.log(`\n ${green}✅ Successfully published to ${result.manifestPath}${reset}`);
}
