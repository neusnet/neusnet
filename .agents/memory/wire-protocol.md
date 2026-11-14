---
name: wire-protocol
description: The HTTP endpoints the daemon serves — manifest relay by domain (own included), node descriptor, range-capable blob fetch at the announced location — plus the signature-skip escape hatch
metadata:
  type: reference
paths:
  - "src/server/protocol.ts"
  - "src/core/utils/network.ts"
  - "src/cli/transfer/**"
  - "src/core/utils/peer.ts"
---

# Wire Protocol

Back to the [index](MEMORY.md).

The P2P wire protocol is stateless HTTP/1.1 (`src/server/protocol.ts`, `handleProtocolRequest`). Exactly three endpoints:

Every well-known URL sits under the one name `/.well-known/neusnet/` (`WELL_KNOWN_PREFIX`), so a single RFC 8615 registration covers them all. `node.json` and `feed.json` sit directly under the prefix; domains live in their own `domains/` segment, so they are never read as a domain.

- **`GET /.well-known/neusnet/domains/<domain>/manifest.json`** → manifest relay (`respondWithDomainManifest`, path from `manifestRelayPath`): the signed manifest of any domain the node carries, **the only manifest route** (the origin is no special case) — its own `<storage>/manifest.json` or a mirrored `mirror/<domain>/manifest.json`, served only if the file's `domain` field matches. Read from disk per request (the daemon context is built once at startup). The segment must already be canonical (lowercase A-label/punycode, LDH syntax, one or more labels so `localhost` is valid, no trailing dot, ≤253): it is checked with `isCanonicalDomain` (`src/core/utils/id.ts`, the one naming rule shared with `publish` and the client) before any disk access (blocks `..%2F` traversal; `URL.pathname` is not decoded) and **never normalized**, so one domain has one URL. Anything else, or a domain not carried, → 404 (no 400).
  - Client (`fetchAndVerifyManifest`, `src/core/mirror.ts`) asks only the relay route, even when the peer is the domain itself, after canonicalizing the domain (`canonicalDomain`: rejects anything but letters, digits, hyphens and dots first, because `domainToASCII` would cut `a/b` to `a`; then lowercase, A-label, trailing dot stripped; invalid → "Invalid domain"). 404 → fails ("peer does not carry"); any other error → fails with the HTTP status. No fallback path: the protocol is pre-release, so there are no old peers to support.
  - Safe because the key comes from DNS (or `--key`) for the *requested* domain and `domain` is pinned. It proves **integrity, not freshness**: a relay can serve an older manifest that is still validly signed (rollback/freeze). With `--skip-verify` the relay is fully trusted — it controls `domain` too.
- **`GET /.well-known/neusnet/node.json`** → the node descriptor (`respondWithNodeDescriptor`): `{spec_version, domain?, blobs}`. Unsigned on purpose (blobs verify by hash, manifests against DNS). `blobs` is a URI template with one `{hash}`: a `/path/{hash}` or an absolute `http(s)` URL; `domain` only when the node has its own manifest. Why it exists: BCP 190 (RFC 8820) — a spec must not fix paths on someone else's origin, so the blob path is the node's choice. Set by `NEUS_BLOBS_PATH` (default `DEFAULT_BLOBS_TEMPLATE`), validated by `parseBlobsTemplate` when the context is built (invalid → the daemon refuses to start) and kept on `ServerContext.blobsTemplate`.
  - Client (`resolveBlobTemplate` / `blobUrl`, `src/core/mirror.ts`): `downloadBlob` fetches the descriptor from the peer's **origin** and expands the template. **Required, no fallback to a default path**: missing or invalid → "Peer has no node descriptor", which `PeerList` treats as a dead peer. Cached per origin for 5 min; failures are not cached (`clearBlobTemplateCache` for tests). The announced URL is untrusted input: only `http(s)` is accepted. A peer can send blobs through another host (hash-verified, so no trust needed), but it can also make the client issue GETs to hosts of its choosing.
- **Blobs, at the announced location (default `GET /neus/sha256/:hash`)** → a raw blob from the pool (`respondWithBlob`, `src/core/utils/network.ts`), mounted at the template's prefix (`blobMountPrefix`); an off-host template mounts nothing. **Supports HTTP Range requests** (partial/resumable transfer) with boundary checks. Served from the sharded pool — see [[cas-storage]].

**Peer addressing** (`resolvePeerOrigin`, `src/core/utils/peer.ts`; `mirror` and `transfer` share it): `neus://<domain|ip>[:port]` → `https://…`, **no http fallback** (a public node is reached over TLS, normally behind a reverse proxy on 443); a path, query or credentials in it are rejected (it names a server, not content). `http(s)://` is used as given; a bare `host[:port]` stays plain http on 22123. No `--peer` means `neus://<domain>`. `isPlaintextRemote` flags `http://` to a non-loopback host, and both commands warn. The scheme is only a hint: what proves a node speaks Neusnet is its `node.json` / manifest relay answering. Not built: an origin hint in DNS, a plaintext opt-in setting.

Anything else returns `null` (the daemon answers 404).

**Cache headers** (`src/core/utils/network.ts`): blobs get `Cache-Control: public, max-age=31536000, immutable` and `ETag: "<lowercase hex hash>"` (also on 206); `If-None-Match` (weak, strong, list or `*`, `matchesEtag`) → 304 with no body, decided before the pool read and the range logic. The generic `respondWithFile` stays header-neutral (the gateway shares it); `respondWithBlob` passes the cache headers in. The manifest relay and `node.json` go through `respondWithRevalidatedJson`: `Cache-Control: public, max-age=60`, ETag = SHA-256 of the exact body (hashed per request, since the body is read per request), 304 on match. The 60 s is also the longest a cache can hide a republish, and a rollback to an older signed manifest stays as visible as before: see the limit above.

**CORS** (`withCors`, `handleProtocolRequest`, `src/server/protocol.ts`): every protocol response carries `Access-Control-Allow-Origin: *` and exposes `Content-Length, Content-Range, Accept-Ranges, ETag`, so a plain web page can fetch and verify content. `OPTIONS` on a protocol URL answers 204 (`GET, HEAD, OPTIONS`; `Range, If-None-Match`; 24 h), on anything else it falls through. The daemon's own 404 carries CORS too, so a browser can read a missing-blob 404. The gateway (port 23221) is not part of this.

**Escape hatch, use with care**: `mirror` and `transfer` accept `--skip-verify`, which bypasses manifest signature verification and prints a loud `⚠️ WARNING` and skips DNS identity resolution (`mirror` says the identity is UNVERIFIED). The manifest `domain` check still applies. Both commands fetch through `fetchAndVerifyManifest` — see [[manifest-signing]]. Code: `src/cli/mirror/mirror.ts`, `src/cli/transfer/transfer.ts`. Default is verify-on; only skip for trusted/testing peers.

