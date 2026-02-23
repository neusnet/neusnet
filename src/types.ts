/**
 * Metadata for a single file in the Neusnet protocol.
 */
export interface FileMetadata {
  /** Relative path within the bucket (e.g., "/photos/vacation.jpg") */
  path: string;
  /** Content hash (SHA-256) prefixed with "sha256:" */
  hash: string;
  /** File size in bytes */
  size: number;
  /** Standard MIME type (e.g., "image/jpeg") */
  mime_type: string;
  /** ISO 8601 modification timestamp */
  modified: string;
}

/**
 * Represents a file or directory entry in a bucket.
 *
 * Why the "type" property is important?
 * In Linux, while "everything is a file," the system differentiates between types via inode mode bits.
 * In the Neusnet protocol, we are operating in a Content-Addressable Storage (CAS) environment
 * where every asset is just a blob identified by a hash.
 */
export interface DirectoryEntry {
  /** Name of the entry (e.g., "vacation.jpg" or "photos") */
  name: string;
  /** Whether the entry is a file or another directory index */
  type: 'file' | 'directory';
  /** Content hash of the file or the DirectoryIndex blob for subdirectories */
  hash: string;
  /** Size in bytes (for directories, this is the recursive size) */
  size: number;
  /** Number of files contained within (1 for files, recursive sum for directories) */
  count: number;
  /** Standard MIME type (only for files) */
  mime_type?: string;
  /** ISO 8601 modification timestamp */
  modified: string;
}

/**
 * A logical grouping of files published by a domain.
 * This is the high-level metadata stored in the root neusnet.manifest.json.
 */
export interface Bucket {
  id: string; // e.g. "root"
  path: string; // e.g. "/"
  description?: string;
  total_size: number; // calculated
  file_count: number; // calculated
  /**
 * The hash of the BucketIndex JSON blob stored in the pool.
 * Format: "sha256:..."
 */
  index_hash: string;
  updated?: string;
}

/**
 * The actual content part of a bucket.
 * This object is stringified to JSON, stored in the pool as a blob,
 * and pointed to by a Bucket's index_hash.
 */
export interface BucketIndex {
  bucket_id: string; // the id of the bucket
  path: string; // the relative path the index represts (e.g. "/", "/docs")
  entries: DirectoryEntry[];
}

/**
 * Used during the publishing process to carry file lists
 * before they are sharded into a BucketIndex blob.
 */
export interface BucketDraft {
  id: string; // the id of the bucket
  path: string; // the relative path the index represts (e.g. "/", "/docs")
  description?: string; // a description of the bucket
  entries: DirectoryEntry[]; // the entries of the bucket
}

/**
 * Metadata for a relay server.
 */
export interface RelayInfo {
  url: string; // e.g. "https://relay.example.com"
  location?: string;
  capabilities: string[]; // e.g. ["peer_registry"]
}

/**
 * The root manifest file (neusnet.manifest.json).
 */
export interface Manifest {
  spec_version: string; // the version of the manifest format - e.g. "1.0"
  domain: string; // the domain this manifest belongs to
  signature: string; // Ed25519 signature of the `content`
  content: {
    metadata: {
      title: string; // the title of the domain
      description?: string; // a description of the domain
      timestamp: number; // the timestamp of the manifest
      maintainer?: string; // the maintainer of the domain
      updated: string; // ISO timestamp
    };
    buckets: Bucket[]; // the buckets of the domain
    relays: RelayInfo[]; // the relays of the domain
  };
}

/**
 * Defines how this node participates in the network.
 */
export enum ParticipationMode {
  /** Download and use files, but don't tell anyone you have them. */
  PRIVATE = "private",
  /** Share only with peers on the local network (mDNS). */
  LOCAL = "local",
  /** Actively seed to the public internet via the Relay. */
  PUBLIC = "public"
}

/**
 * A user's subscription to a remote Neusnet domain.
 * Saved locally on the user's machine.
 */
export interface Subscription {
  /** The domain being followed */
  domain: string;
  /** Timestamp of the last manifest check for updates */
  lastChecked: string;
  /** Configuration for mirroring specific buckets */
  buckets: {
    [bucketId: string]: {
      /** Private/Local/Public sharing setting */
      participation: ParticipationMode;
    }
  }
}

/**
 * The subscription ledger file (subscriptions.json).
 */
export interface SubscriptionLedger {
  version: string;
  updated: string;
  subscriptions: Record<string, Subscription>;
}

/**
 * Represents an ephemeral peer in the swarm.
 */
export interface PeerInfo {
  host: string; // IP or Domain
  port: number;
  protocol: "http" | "https";
  /** Capabilities this peer supports (e.g. "v1", "merkle") */
  capabilities: string[];
}

/**
 * Global configuration for the local Neusnet daemon.
 */
export interface LocalConfiguration {
  /** The root directory for Neusnet (default: ~/neus) */
  storagePath: string;
  /** Port for the daemon to listen on */
  port: number;
  /** Optional: Identity configuration for publishing content */
  identity?: {
    domain: string;
    privateKeyPath: string;
  };
}

/**
 * Represents a keypair for signing and verifying messages.
 */
export interface KeyPair {
  privateKey: Uint8Array;
  publicKey: Uint8Array;
}

/**
 * Metadata for a single blob (content file).
 */
export interface BlobMetadata {
  file_name: string;
  mime_type: string;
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
 * Event data emitted during the recursive folder ingestion (discovery and hashing).
 */
export interface IngestProgressEvent {
  type: "directory" | "file";
  name: string;
  status: "discovered" | "stored";
  indent: string;
  isLast: boolean;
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