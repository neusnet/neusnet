/**
 * CAS - Content Addressable Storage
 *
 * This module handles the storage of files in a content-addressable manner.
 */

import { relative } from "path";
import type { FileMetadata, PublishOptions } from "../../types";
import { storeContent } from "../storage";
import { joinProtocolPaths } from "./paths";

/**
 * Processes the content-addressable storage by hashing and storing the files.
 *
 * @param filePaths
 * @param folder
 * @param options
 * @returns
 */
export async function processCAS(
  filePaths: string[],
  baseFolder: string,
  options: PublishOptions,
): Promise<FileMetadata[]> {
  const filesMetadata: FileMetadata[] = [];

  for (const filePath of filePaths) {
    const relativePath = relative(baseFolder, filePath);
    // Construct the virtual protocol path (ensuring no leading /)
    // It uses options.path to prefix the files within the bucket
    let pathPrefix = (options.path || "");
    const virtualPath = joinProtocolPaths(pathPrefix, relativePath);

    console.log(`  ▲ ${virtualPath}`);

    const fileBlob = Bun.file(filePath);
    const mime_type = fileBlob.type || "application/octet-stream";

    const meta = await storeContent(filePath, options.storageRoot, virtualPath);
    meta.mime_type = mime_type;
    filesMetadata.push(meta);
  }

  return filesMetadata;
}