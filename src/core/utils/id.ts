import { domainToASCII } from "url";
import type { IdOptions } from "../../types";

/** The name a node publishes under when no domain is set: it runs, but peers can't verify it. */
export const FALLBACK_DOMAIN = "localhost";

// One or more LDH labels: a single label such as `localhost` is a valid name for a local node
const DOMAIN_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;

/**
 * Whether a name is already in canonical form: lowercase A-label, LDH labels, no trailing dot.
 * Only canonical names appear in manifests and URLs, so one domain has one spelling.
 *
 * @param name The name to check, used as-is (not decoded or normalized).
 */
export function isCanonicalDomain(name: string): boolean {
  return name.length <= 253 && DOMAIN_PATTERN.test(name);
}

/**
 * Brings a domain to its canonical form: trimmed, lowercased, Unicode as an A-label (punycode),
 * trailing dot stripped.
 *
 * @param raw The domain as a user typed it (e.g. `Example.COM.`, `bücher.example`).
 * @returns The canonical name, or null when it can't be a valid name (e.g. `my_node`).
 */
export function canonicalDomain(raw: string): string | null {
  const trimmed = raw.trim();
  // domainToASCII parses a URL host: it cuts at `/ ? #` and decodes `%41`, so `a/b` would
  // silently become `a`. Only letters (any script), digits, hyphens and dots may go in.
  if (!/^[\p{L}\p{M}\p{N}.-]+$/u.test(trimmed)) return null;

  const domain = domainToASCII(trimmed).replace(/\.$/, "");
  return isCanonicalDomain(domain) ? domain : null;
}

/**
 * Resolves the name to publish under from the options or the environment. A missing domain
 * is not an error: DNS is the verification layer, never a precondition to publish, so the
 * node falls back to `localhost` and its content is unverified.
 *
 * @param options
 * @returns The canonical name, and whether it is the fallback.
 * @throws If the given name can't be a valid domain.
 */
export async function resolveIdentity(options: IdOptions): Promise<{ domain: string; isFallback: boolean }> {
  const raw = options.domain || process.env.NEUS_DOMAIN;
  if (!raw) return { domain: FALLBACK_DOMAIN, isFallback: true };

  const domain = canonicalDomain(raw);
  if (!domain) {
    throw new Error(`Invalid domain "${raw}": use letters, digits and hyphens, in dot-separated labels (e.g. example.com or mynode).`);
  }
  return { domain, isFallback: false };
}
