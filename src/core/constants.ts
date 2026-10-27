/**
 * Core protocol constants
 */

export const MANIFEST_PATH = "/.well-known/neusnet.manifest.json";
export const MANIFEST_FILENAME = "neusnet.manifest.json";
export const MANIFEST_RELAY_PREFIX = "/.well-known/neusnet/";
export const MANIFEST_RELAY_SUFFIX = "/manifest.json";
// Set on every relay-route response, so a client can tell "this peer lacks the
// domain" (marked 404) from "this peer predates the relay route" (plain 404).
export const MANIFEST_RELAY_HEADER = "X-Neus-Relay";
export const manifestRelayPath = (domain: string) =>
  `${MANIFEST_RELAY_PREFIX}${domain}${MANIFEST_RELAY_SUFFIX}`;
export const ORPHANS_FILENAME = "orphans.json";
export const DEFAULT_MIME_TYPE = "application/octet-stream";
export const SPEC_VERSION = "1.0";
