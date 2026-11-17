/**
 * Core protocol constants
 */

import { version } from "../../package.json";

// Implementation release (package.json), not the protocol version: bump it there and tag vX.Y.Z
export const NEUS_VERSION = version;

// Every well-known URL of the protocol lives under this one name (RFC 8615)
export const WELL_KNOWN_PREFIX = "/.well-known/neusnet/";
export const MANIFEST_FILENAME = "manifest.json";
// Domains sit in their own segment, so the prefix stays free for other files
export const MANIFEST_RELAY_PREFIX = `${WELL_KNOWN_PREFIX}domains/`;
export const MANIFEST_RELAY_SUFFIX = "/manifest.json";
export const manifestRelayPath = (domain: string) =>
  `${MANIFEST_RELAY_PREFIX}${domain}${MANIFEST_RELAY_SUFFIX}`;
// Each node announces where its blobs are; the spec fixes only this descriptor (BCP 190)
export const NODE_DESCRIPTOR_PATH = `${WELL_KNOWN_PREFIX}node.json`;
export const BLOB_HASH_PLACEHOLDER = "{hash}";
// Reference implementation default, announced in node.json unless NEUS_BLOBS_PATH overrides it
export const DEFAULT_BLOBS_TEMPLATE = `/neus/sha256/${BLOB_HASH_PLACEHOLDER}`;
export const ORPHANS_FILENAME = "orphans.json";
export const DEFAULT_MIME_TYPE = "application/octet-stream";
export const SPEC_VERSION = "1.0";
