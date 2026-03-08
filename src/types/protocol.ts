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
 */
export interface Bucket {
  id: string;
  path: string;
  description?: string;
  total_size: number;
  file_count: number;
  index_hash: string;
  updated?: string;
}

/**
 * The actual content part of a bucket.
 */
export interface BucketIndex {
  bucket_id: string;
  path: string;
  entries: DirectoryEntry[];
}

/**
 * Used during the publishing process to carry file lists.
 */
export interface BucketDraft {
  id: string;
  path: string;
  description?: string;
  entries: DirectoryEntry[];
}

/**
 * Metadata for a relay server.
 */
export interface RelayInfo {
  url: string;
  location?: string;
  capabilities: string[];
}

/**
 * The root manifest file (neusnet.manifest.json).
 */
export interface Manifest {
  spec_version: string;
  domain: string;
  signature: string;
  content: {
    metadata: {
      title: string;
      description?: string;
      timestamp: number;
      maintainer?: string;
      updated: string;
    };
    buckets: Bucket[];
    relays: RelayInfo[];
  };
}

/**
 * Metadata for a single blob (content file).
 */
export interface BlobMetadata {
  file_name: string;
  mime_type: string;
}

/**
 * Options for resolving identity (domain).
 */
export interface IdOptions {
  domain?: string;
}

/**
 * Options for resolving private keys.
 */
export interface KeyOptions {
  /** Explicit hex key or path to key file */
  key?: string;
  /** Root directory for storage (to find identity.key) */
  storageRoot: string;
}

/**
 * Represents a file that has been detached from a manifest
 * but not yet verified as an orphan across all domains.
 */
export interface OrphanCandidate {
  hash: string;
  name: string;
  size: number;
}
