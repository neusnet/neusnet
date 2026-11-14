// A node that listens on its own port, with no proxy in front: the pre-TLS default of the protocol
const DEFAULT_NODE_PORT = 22123;

const LOOPBACK_HOSTS = new Set(["localhost", "[::1]"]);

/**
 * Turns what the user typed after `--peer` into the base URL the client fetches from.
 *
 * - `neus://<domain|ip>[:port]` is a node that speaks Neusnet over TLS: always `https`, no fallback.
 *   It names a server, not content, so a path, query or credentials are rejected.
 * - `http://` and `https://` are used as given.
 * - A bare `host[:port]` is plain http, on the default node port when none is given.
 *
 * @param peer The peer as typed.
 * @throws If a `neus://` peer is not a plain host.
 */
export function resolvePeerOrigin(peer: string): string {
  if (peer.startsWith("neus://")) {
    let url: URL;
    try {
      url = new URL(`https://${peer.slice("neus://".length)}`);
    } catch {
      throw new Error(`Invalid peer "${peer}": expected neus://<domain|ip>[:port]`);
    }
    if ((url.pathname !== "/" && url.pathname !== "") || url.search || url.hash || url.username || url.password) {
      throw new Error(`Invalid peer "${peer}": a peer is a host, not a path (neus://<domain|ip>[:port])`);
    }
    return url.origin;
  }

  if (/^https?:\/\//.test(peer)) return peer;
  return peer.includes(":") ? `http://${peer}` : `http://${peer}:${DEFAULT_NODE_PORT}`;
}

/**
 * Whether fetching from this URL sends everything in clear text over a network we don't control.
 * Loopback is fine; any other `http://` host is not.
 */
export function isPlaintextRemote(url: string): boolean {
  const { protocol, hostname } = new URL(url);
  if (protocol !== "http:") return false;
  return !(LOOPBACK_HOSTS.has(hostname) || /^127\./.test(hostname));
}
