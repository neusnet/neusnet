/**
 * Options for the publish command.
 */
export interface PublishOptions {
  bucket: string;
  path: string;
  storageRoot: string;
  domain?: string;
  key?: string;
  replace?: boolean;
}

/**
 * The result of a successful folder publication.
 */
export interface PublishResult {
  manifestPath: string;
  hash: string;
  size: number;
  count: number;
}

/**
 * Event data emitted during the recursive folder ingestion.
 */
export interface IngestProgressEvent {
  type: "directory" | "file";
  name: string;
  status: "discovered" | "processing" | "stored";
  indent: string;
  isLast: boolean;
  bytesDone?: number;
  totalBytes?: number;
}

/**
 * Event data emitted during the recursive Merkle-DAG detachment.
 */
export interface UnpublishProgressEvent {
  type: "directory" | "file";
  name: string;
  status: "removed";
  indent: string;
  isLast: boolean;
}

/**
 * Structured messages exchanged between the Orchestrator and Node/Gateway.
 */
export type IPCMessage =
  | { type: "ready" }
  | { type: "log"; payload: string }
  | { type: "status"; payload: {
      uptime: number;
      memory: number;
      files: number;
      buckets: number;
    }};


/**
 * Result of a garbage collection run.
 */
export interface GCResult {
  liveHashes: number;
  orphansFound: number;
  bytesReclaimable: number;
  filesDeleted: number;
  orphans?: Array<{ hash: string; size: number; name?: string }>;
}