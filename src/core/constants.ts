/**
 * Core protocol constants
 */

// Every well-known URL of the protocol lives under this one name (RFC 8615)
export const WELL_KNOWN_PREFIX = "/.well-known/neusnet/";
export const MANIFEST_PATH = `${WELL_KNOWN_PREFIX}manifest.json`;
export const MANIFEST_FILENAME = "neusnet.manifest.json";
// Domains sit in their own segment, so the prefix stays free for other files
export const MANIFEST_RELAY_PREFIX = `${WELL_KNOWN_PREFIX}domains/`;
export const MANIFEST_RELAY_SUFFIX = "/manifest.json";
export const manifestRelayPath = (domain: string) =>
  `${MANIFEST_RELAY_PREFIX}${domain}${MANIFEST_RELAY_SUFFIX}`;
export const ORPHANS_FILENAME = "orphans.json";
export const DEFAULT_MIME_TYPE = "application/octet-stream";
export const SPEC_VERSION = "1.0";
