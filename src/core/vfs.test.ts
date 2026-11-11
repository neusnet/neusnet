import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { lstat, mkdir, readFile, rm, writeFile } from "fs/promises";
import { join } from "path";
import { buildVfsBridge } from "./vfs";
import { commitBucketIndex, getPoolPath } from "./storage";
import { updateSubscription } from "./subscription";
import { calculateHash } from "./hash";
import { ParticipationMode } from "../types";
import type { Manifest } from "../types";

describe("VFS bridge", () => {
  const root = join(import.meta.dir, "../../test/vfs-temp");

  beforeEach(async () => {
    await rm(root, { recursive: true, force: true });
    await mkdir(root, { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test("a partial mirror of a single file links that blob without loading it as an index", async () => {
    const content = "hello";
    const fileHash = calculateHash(new TextEncoder().encode(content));
    const blobPath = getPoolPath(fileHash, root);
    await mkdir(join(blobPath, ".."), { recursive: true });
    await writeFile(blobPath, content);

    const index = await commitBucketIndex({
      bucket_id: "docs",
      path: "/",
      entries: [{ name: "big.bin", type: "file", hash: fileHash, size: content.length, count: 1, modified: "2026-03-14T00:00:00Z" }]
    }, root);

    const manifest = {
      domain: "peer.example",
      content: { buckets: [{ id: "docs", path: "/", index_hash: index, total_size: 0, file_count: 1 }] }
    } as unknown as Manifest;
    await updateSubscription(root, "peer.example", {
      buckets: { docs: { participation: ParticipationMode.LOCAL, target_path: "big.bin" } }
    });

    await buildVfsBridge(manifest, root, "mirror");

    const linked = join(root, "mirror", "peer.example", "virtual", "big.bin");
    expect((await lstat(linked)).isSymbolicLink()).toBe(true);
    expect(await readFile(linked, "utf-8")).toBe(content);
  });
});
