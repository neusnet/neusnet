import { join } from "path";
import { buildVfsBridge } from "../../core/vfs";

export async function vfsAction(options: { storageRoot: string; mirror?: string }) {
  let manifestPath: string;
  let type: 'pool' | 'mirror' = 'pool';

  if (options.mirror) {
    // 1. Target the mirrored manifest
    // Path: storage/mirror/domain.com/neusnet.manifest.json
    manifestPath = join(options.storageRoot, "mirror", options.mirror, "neusnet.manifest.json");
    type = 'mirror';
  } else {
    // 2. Default to the local origin manifest
    manifestPath = join(options.storageRoot, "neusnet.manifest.json");
    type = 'pool';
  }

  const manifestFile = Bun.file(manifestPath);
  if (!(await manifestFile.exists())) {
    console.error(`❌ No manifest found at: ${manifestPath}`);

    if (options.mirror) {
      console.log(`Hint: Ensure you have mirrored ${options.mirror} before building its VFS view.`);
    }

    return;
  }

  try {
    const manifest = await manifestFile.json();
    await buildVfsBridge(manifest, options.storageRoot, type);

    console.log(`✅ Virtual bridge rebuilt for [${type}/${manifest.domain}]`);
  } catch (err) {
    console.error(`❌ Failed to parse manifest at ${manifestPath}:`, err);
  }
}
