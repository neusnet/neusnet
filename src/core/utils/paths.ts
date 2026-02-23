/**
 * Normalizes a protocol path to ensure it is relative and sanitized.
 * Removes ALL leading slashes to prevent absolute path traversal
 * and ensure uniform CID generation.
 * Also converts backslashes to forward slashes for cross-platform consistency.
 *
 * @param path The raw path string
 * @returns The normalized path
 */
export function normalizePath(path: string): string {
  if (!path) return '';
  // Convert backslashes to forward slashes, strip leading and trailing slashes
  return path.replace(/\\/g, '/')
             .replace(/^\/+/, '')
             .replace(/\/+$/, '');
}

/**
 * Joins multiple path segments into a single protocol path using forward slashes.
 * Ensures the result is normalized.
 *
 * @param parts The path segments to join
 * @returns The joined and normalized protocol path
 */
export function joinProtocolPaths(...parts: string[]): string {
  return parts
    .map(p => p.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, ''))
    .filter(Boolean)
    .join('/');
}

/**
 * Deterministic binary comparison for sorting.
 * The use of < and > is to avoid locale-dependent behavior (localeCompare).
 *
 * @param a The first path
 * @param b The second path
 * @returns -1 if a < b, 1 if a > b, 0 if a === b
 */
export function compareProtocolStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}


/**
 * Ensures a path ends with a slash.
 * Useful for prefix matching to avoid "photos-extra" matching "photos".
 *
 * @param path The raw path string
 * @returns The path with a trailing slash
 */
export function ensureTrailingSlash(path: string): string {
  return path.endsWith('/') ? path : `${path}/`;
}

/**
 * Safely removes a bucket prefix from a file path to get the relative path.
 * Example: "photos/vacation.jpg" with prefix "photos" -> "vacation.jpg"
 *
 * @param path The raw path string
 * @param prefix The bucket prefix
 * @returns The clean path
 */
export function stripBucketPrefix(path: string, prefix: string): string {
  const cleanPath = normalizePath(path);
  const cleanPrefix = normalizePath(prefix);

  if (cleanPrefix === '') return cleanPath; // Root bucket case

  if (cleanPath === cleanPrefix) {
    return "";
  }

  const prefixWithSlash = cleanPrefix + "/";
  if (cleanPath.startsWith(prefixWithSlash)) {
    return normalizePath(cleanPath.slice(prefixWithSlash.length));
  }

  return cleanPath;
}

/**
 * Returns the canonical path for a given virtual path.
 *
 * @param virtualPath The virtual path
 * @returns The canonical path
 */
export function getCanonicalPath(virtualPath: string): string {
  const decodedPath = decodeURIComponent(virtualPath);
  const canonicalPath = (decodedPath.endsWith("/") && decodedPath !== "/")
    ? decodedPath.slice(0, -1)
    : decodedPath;

  return canonicalPath;
}

/**
 * Strips the '/neus' prefix from a URL to get the virtual path.
 *  e.g. /neus/images/cat.jpg -> /images/cat.jpg
 *
 * @param url The URL to strip the prefix from
 * @returns The virtual path
 */
export function getVirtualPathFromUri(url: URL): string {
  let virtualPath = (url.pathname + url.hash);
  if (virtualPath === "/neus") {
    virtualPath = "/";
  } else if (virtualPath.startsWith("/neus/")) {
    virtualPath = virtualPath.slice(5); 
  }

  const decoded = decodeURIComponent(virtualPath);
  return (decoded === "" || decoded === "/") ? "/" : decoded;
}
