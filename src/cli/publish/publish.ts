import { readdir } from "fs/promises";
import { join, relative } from "path";
import { createManifest } from "../../core/manifest";
import { storeContent } from "../../core/storage";
import type { BucketDraft, FileMetadata } from "../../types";

export async function publishAction(
  folder: string,
  options: {
    bucket: string,
    path: string,
    storage: string,
    domain?: string;
    key?: string;
  }
) {
  // 1. Resolve Identity (Domain and Private Key)
  const domain = await resolveIdentity(options);
  const privateKey = await resolvePrivateKey(options);

  // 2. Scan for Files
  const ignoreList = await getIgnoreList();
  const filePaths = await walkDir(folder, ignoreList);

  console.log(`Publishing ${filePaths.length} files to bucket: ${options.bucket}`);

  // 3. Process & Hash ("CAS- Content-Addressable Storage" loop)
  const filesMetadata: FileMetadata[] = [];
  for (const filePath of filePaths) {
    const relativePath = relative(folder, filePath);
    // Construct the virtual protocol path (ensuring no leading /)
    const virtualPath = join(options.path || "", relativePath).replace(/^\/+/, "");

    process.stdout.write(`  ▲ ${virtualPath}... `);

    // 1. Detect MIME
    const fileBlob = Bun.file(filePath);
    const mimeType = fileBlob.type || "application/octet-stream";

    // 2. Hash and move to the pool (hash + copy)
    const meta = await storeContent(filePath, options.storage, virtualPath);

    // 3. Update the mime type
    meta.mimeType = mimeType;

    // 4. Save for the manifest
    filesMetadata.push(meta);

    process.stdout.write("Done.\n");
  }

  // 4. Finalize & Sign Manifest
  const bucketDraft: BucketDraft = {
    id: options.bucket || "root",
    path: options.path || "/",
    description: `Published via CLI from ${folder}`,
    files: filesMetadata,
  };

  // Generate signed manifest
  const manifest = createManifest(domain, [bucketDraft], privateKey);

  // Write it to disk as neusnet.manifest.json
  const manifestPath = join(options.storage, "neusnet.manifest.json");
  await Bun.write(manifestPath, JSON.stringify(manifest, null, 2));

  console.log(`\n Successfully published to ${manifestPath}`);
}

async function walkDir(dir: string, ignoreList: Set<string>): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;

    const fullPath = `${dir}/${entry.name}`;

    if (ignoreList.has(entry.name.toLocaleLowerCase())) {
      console.log(`Skipping ignored file: ${fullPath}`);
      continue;
    }

    if (entry.isDirectory()) {
      // RECURSE: setp into the folder
      const subFiles = await walkDir(fullPath, ignoreList);
      files.push(...subFiles);
    } else {
      files.push(fullPath);
    }
  }

  return files;
}

async function resolveIdentity(options: any): Promise<string> {
  const domain = options.domain || process.env.NEUSNET_DOMAIN;

  if (!domain) {
    throw new Error("Missing Domain or Private Key. Use --domain/--key or set NEUSNET_DOMAIN/NEUSNET_PRIVATE_KEY in .env");;
  }

  return domain;
}

async function resolvePrivateKey(options: any): Promise<string> {
  let privateKey = options.key || process.env.NEUSNET_PRIVATE_KEY;
  const isHex = /^[0-9a-fA-F]{64}$/.test(privateKey);
  if (!isHex) {
    const keyFile = Bun.file(privateKey);
    if (await keyFile.exists()) {
      console.log(`Loading key from file: ${privateKey}`);
      privateKey = (await keyFile.text()).trim();
    } else {
      throw new Error("Private Key must be a 64-char hex string or a valid file path.");
    }
  }

  return privateKey;
}

/**
 * Reads NEUSNET_IGNORE from env and returns a Set of normalized ignore patterns.
 * Handles empty strings and whitespace correctly.
 *
 * @returns {Set<string>} A set of normalized ignore patterns.
 */
async function getIgnoreList(): Promise<Set<string>> {
  const raw = process.env.NEUSNET_IGNORE || "thumbs.db,desktop.ini";

  const patterns = raw.split(",")
    .map(s => s.trim().toLocaleLowerCase())
    .filter(s => s.length > 0);

  return new Set(patterns);
}