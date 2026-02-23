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

/**
 * Server context for the daemon.
 */
export interface ServerContext {
  domain: string;
  bucketCount: number;
  totalSize: number;
  hashes: Map<string, { mime_type: string; file_name: string }>;
  paths: Map<string, { hash: string; mime_type: string; size: number; file_name: string }>;
  directories: Map<string, Set<string>>;
}
