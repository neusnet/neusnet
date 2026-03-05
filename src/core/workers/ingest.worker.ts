declare var self: Worker;
import { ingestFolder } from "../ingest";

self.onmessage = async (event: MessageEvent) => {
  const {
    folderPath,
    bucketId,
    storageRoot,
    virtualPath,
    ignoreList,
    indent
  } = event.data;

  try {
    const result = await ingestFolder(
      folderPath,
      bucketId,
      storageRoot,
      virtualPath,
      new Set(ignoreList),
      {
        indent,
        onProgress: (progress) => {
          self.postMessage({ type: "progress", data: progress });
        },
      }
    );
    self.postMessage({ type: "result", data: result });
  } catch (error) {
    self.postMessage({
      type: "error",
      error: error instanceof Error ? error.message : String(error)
    });
  }
};