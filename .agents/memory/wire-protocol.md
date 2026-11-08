---
name: wire-protocol
description: The three HTTP endpoints the daemon serves — own manifest, manifest relay by domain, range-capable blob fetch — plus the signature-skip escape hatch
metadata:
  type: reference
paths:
  - "src/server/protocol.ts"
  - "src/core/utils/network.ts"
  - "src/cli/transfer/**"
---

# Wire Protocol

Back to the [index](MEMORY.md).

The P2P wire protocol is stateless HTTP/1.1 (`src/server/protocol.ts`, `handleProtocolRequest`). Exactly three endpoints:

Every well-known URL sits under the one name `/.well-known/neusnet/` (`WELL_KNOWN_PREFIX`), so a single RFC 8615 registration covers them all. Domains live in their own `domains/` segment, so new files (e.g. the planned `feed.json`) can go directly under the prefix without being read as a domain.

- **`GET /.well-known/neusnet/manifest.json`** → the node's **own** signed manifest (`respondWithManifest`). Path is `MANIFEST_PATH` constant. No client in the repo fetches it; clients use the relay route. See [[manifest-signing]].
- **`GET /.well-known/neusnet/domains/<domain>/manifest.json`** → manifest relay (`respondWithDomainManifest`, path from `manifestRelayPath`): the signed manifest of any domain the node carries — its own `<storage>/neusnet.manifest.json` or a mirrored `mirror/<domain>/neusnet.manifest.json`, served only if the file's `domain` field matches. Read from disk per request (the daemon context is built once at startup). The domain is lowercased and validated against a hostname regex before any disk access (blocks `..%2F` traversal; `URL.pathname` is not decoded) → 400. Not carried → 404.
  - Client (`fetchAndVerifyManifest`, `src/core/mirror.ts`) asks only the relay route, even when the peer is the domain itself. 404 → fails ("peer does not carry"); any other error → fails with the HTTP status. No fallback path: the protocol is pre-release, so there are no old peers to support.
  - Safe because the key comes from DNS (or `--key`) for the *requested* domain and `domain` is pinned. It proves **integrity, not freshness**: a relay can serve an older manifest that is still validly signed (rollback/freeze). With `--skip-verify` the relay is fully trusted — it controls `domain` too.
- **`GET /neus/sha256/:hash`** → a raw blob from the pool (`respondWithBlob`, `src/core/utils/network.ts`). **Supports HTTP Range requests** (partial/resumable transfer) with boundary checks. Served from the sharded pool — see [[cas-storage]].

Anything else returns `null` (falls through to the gateway/404).

**Escape hatch, use with care**: `mirror` and `transfer` accept `--skip-verify`, which bypasses manifest signature verification and prints a loud `⚠️ WARNING` and skips DNS identity resolution (`mirror` says the identity is UNVERIFIED). The manifest `domain` check still applies. Both commands fetch through `fetchAndVerifyManifest` — see [[manifest-signing]]. Code: `src/cli/mirror/mirror.ts`, `src/cli/transfer/transfer.ts`. Default is verify-on; only skip for trusted/testing peers.

