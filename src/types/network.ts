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
