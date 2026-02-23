/**
 * This module handles the resolution of the identity (domain).
 */

/**
 * Resolves the identity (domain) from the options or environment variables.
 *
 * @param options
 * @returns
 */
export async function resolveIdentity(options: any): Promise<string> {
  const domain = options.domain || process.env.NEUS_DOMAIN;
  if (!domain) {
    throw new Error("Missing Domain. Provide a domain via --domain or define NEUS_DOMAIN in your environment.");
  }

  return domain;
}
