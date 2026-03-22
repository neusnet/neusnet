declare var self: Worker;
import { ingestObject } from "../ingest";

self.onmessage = async (event: MessageEvent) => {
  const {
    objectPath,
    objectType,
    bucketId,
    storageRoot,
    virtualPath,
    ignoreList,
    indent
  } = event.data;

  try {
    const result = await ingestObject(
      objectPath,
      objectType,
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