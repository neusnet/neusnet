/**
 * Represents an ephemeral peer in the swarm.
 */
export interface PeerInfo {
  host: string;
  port: number;
  protocol: "http" | "https";
  /** Capabilities this peer supports (e.g. "v1", "merkle") */
  capabilities: string[];
}

import type { Manifest, SubscriptionLedger } from "./index";

/**
 * Server context for the daemon.
 */
export interface ServerContext {
  domain: string;
  /** Blob location announced in node.json: a `/path/{hash}` the daemon mounts, or an absolute URL template */
  blobsTemplate: string;
  bucketCount: number;
  totalSize: number;
  fileCount: number;
  /** Complete subscription ledger */
  subscriptions: SubscriptionLedger | null;
  /** Complete manifests cached by domain name for lazy resolution */
  manifests: Map<string, Manifest>;
  hashes: Map<string, { mime_type: string; file_name: string }>;
  paths: Map<string, { hash: string; mime_type: string; size: number; file_name: string }>;
  directories: Map<string, Set<string>>;
}

/**
 * Metadata shape for a resolved file path, as stored in context.paths.
 */
export type PathMeta = {
  hash: string;
  mime_type: string;
  size: number;
  file_name: string
};

/**
 * A normalized item ready for the explorer template.
 */
export type ExplorerItem = {
  name: string;
  isDir: boolean;
  hash: string | undefined;
  protocolPath: string;
  mime_type?: string;
};

/**
 * Represents the parsed information about a range request.
 */
export interface RangeInfo {
  start: number;
  end: number;
  length: number;
  contentRange: string;
}

/**
 * Tracks download progress for UI updates.
 */
export interface DownloadProgress {
  downloaded: number;
  total: number;
  transferredInSession: number; // For speed calculation
}

/**
 * Tracks overall session progress for UI updates during multi-file transfers.
 */
export interface SessionStatus {
  currentFile: string;
  filesDone: number;
  totalFiles: number;
  bytesDone: number;
  totalBytes: number;
  startTime: number;
}