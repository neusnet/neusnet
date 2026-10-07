import { join } from "path";
import { buildVfsBridge } from "../../core/vfs";
import { fail, success } from "../utils/style";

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
    fail(`No manifest found at: ${manifestPath}`);

    if (!options.mirror) {
      console.log(`\n💡 Tip: Since this appears to be a mirror node, did you mean to build a mirrored view?`);
      console.log(`   Try: neus vfs --mirror <domain>`);
    } else {
      console.log(`\n💡 Hint: Ensure you have successfully mirrored '${options.mirror}' before building its VFS view.`);
      console.log(`   Check: ${join(options.storageRoot, "mirror", options.mirror)}`);
    }

    return;
  }

  try {
    const manifest = await manifestFile.json();
    await buildVfsBridge(manifest, options.storageRoot, type);

    success(`Virtual bridge rebuilt for [${type}/${manifest.domain}]`);
  } catch (err) {
    fail(`Failed to parse manifest at ${manifestPath}: ${err}`);
  }
}
