# Plan: peer feed

Status: draft. Depends on [known-peers](known-peers.md).

## Problem

Only the node itself knows which domains it mirrors and where it got them. Someone who
wants to find another copy of a domain has to be told about it directly.

## Goal

A node can publish a **signed** feed of the domains it carries at
`GET /.well-known/neusnet.peers.feed.json` on the daemon port (22123). The feed is a
[JSON Feed 1.1](https://jsonfeed.org/version/1.1) document, so any feed reader can follow
it without Neusnet. Readers ignore the `_neusnet` extension, and Neusnet-aware tools use
it to check the signature. Each node decides whether to publish one. Nodes that don't
publish return a plain 404.

The path follows the `neusnet.` prefix of `/.well-known/neusnet.manifest.json`, so it
can't clash with another tool on the same host. It also stays outside the relay prefix
`/.well-known/neusnet/`, where a file name would be read as a domain.

Two layers stay separate:

- **Discovery (the feed):** where content can be found. Public. The signature proves
  **who published it**, not that its claims are true.
- **Access (Neusnet):** fetching and checking the content. The manifest signature is
  checked against the DNS key and every blob is hashed. A feed, signed or not, can't get
  bad content accepted.

The feed is passive: it's served only when someone asks for it. There's no broadcast,
multicast or announcing.

## Out of scope

- **Crawling, indexing and search, by design.** The daemon publishes its own feed and
  never reads other nodes' feeds or follows peers-of-peers. Crawlers, directories and
  search engines are built outside the protocol, by anyone, with or without Neusnet. No
  global index goes into the protocol, so no single index can become a central point to
  attack or control.
- Push and announce (the `/api/announce` relay in the spec).
- Atom or RSS output. These could come later as a second output format.
- mDNS.

## Behaviour

- **Enabled via config:** `NEUS_PEERS_FEED=true` in `neus.conf` (or the env). Off by
  default. When off, the route returns `null` and the request falls through to a plain
  404, as if the endpoint didn't exist. This setting is separate from `NEUS_PEERS`
  (known-peers), because recording peers is local and publishing a feed is public.
- **Publishing needs a domain identity:** `NEUS_DOMAIN` set and `identity.key` present,
  with its public key in `_neusnet.<domain>` DNS. Without them, the daemon warns at
  startup and keeps the feed off. Nodes without a domain stay dark.
- **Built from data the node already has:** the subscriptions and the saved mirrored
  manifests under `<storage>/mirror/<domain>/`. Nothing new is fetched to build it.
- **One item per domain carried:**

```json
{
  "version": "https://jsonfeed.org/version/1.1",
  "title": "neus node mirror.example.org",
  "feed_url": "http://mirror.example.org:22123/.well-known/neusnet.peers.feed.json",
  "items": [
    {
      "id": "example.com",
      "url": "neus://example.com",
      "content_text": "Mirrors example.com",
      "date_modified": "2026-10-28T14:30:00Z",
      "_neusnet": {
        "root": "sha256:…",
        "updated": "2026-10-28T14:00:00Z"
      }
    }
  ],
  "_neusnet": {
    "spec_version": "1.0",
    "domain": "mirror.example.org",
    "updated": "2026-10-28T14:30:00Z",
    "signature": "<hex>"
  }
}
```

- `date_modified` changes when that domain's saved manifest changes, so readers are told
  about updates.
- Item `_neusnet.root` / `updated` come from the saved signed manifest. A reader can
  compare them with the origin to see whether the mirror is up to date.
- Items are sorted by `id` with `<` / `>`, not `localeCompare`.
- Partial mirrors (`mirror --at`) are listed but marked as partial, so readers don't
  expect the whole domain.

## Signing

Same primitives as the manifest (`.agents/memory/manifest-signing.md`): Ed25519 through
`src/core/keys.ts`, `canonicalStringify`, signature stored as hex, and the verifying key
taken **only** from `_neusnet.<domain>` DNS. It never comes from the feed or the peer.

The difference is **what** gets signed. The manifest signs an inner `content` block, but
a feed's `items` must stay at the top level for feed readers to work. So the signed bytes
are `canonicalStringify` of the **whole feed with `_neusnet.signature` removed**:

- Every item and every top-level field is covered, including `_neusnet.domain`. The
  manifest needs a separate domain check because its `domain` sits outside the signed
  block. Here a swapped domain breaks the signature.
- Adding, removing or reordering an item breaks the signature.
- `_neusnet.updated` is signed. A reader that keeps the last feed it saw from a domain
  rejects an older one, the same idea as `checkRollback` for manifests. A replayed or
  frozen copy is still valid, but it can be recognised as stale.

Verification, for a Neusnet-aware reader:

1. Fetch the feed and read `_neusnet.domain`.
2. Resolve `_neusnet.<domain>` and parse the key (`resolveDomainKey`, `parsePublicKeyHex`).
3. Remove `_neusnet.signature`, then `canonicalStringify` the rest and verify.
4. Reject the feed if `updated` is older than the last copy seen.

Serving: the feed is built and signed when the node's state changes, not on every
request. The daemon caches the signed bytes and serves them with `ETag` (the SHA-256
of those bytes), answering `If-None-Match` with 304, so crawlers and readers that poll
cost almost nothing.

## Steps

1. **Setting.** Read `NEUS_PEERS_FEED` (off unless `true`). Document it in `neus.conf.example`.
   Files: `src/core/config.ts`, `neus.conf.example`. Check: unit test for the default.
2. **Feed builder.** A function that turns the storage state into the unsigned feed
   object. It reads only from disk and has no side effects.
   Files: new `src/core/feed.ts` + test. Check: unit tests for an empty node, a full
   mirror, a partial mirror, a corrupt saved manifest (skipped), and deterministic output.
3. **Sign and verify.** `signFeed(feed, privateKey)` and `verifyFeed(feed, publicKey)`,
   using the scheme above.
   Files: `src/core/feed.ts`. Check: round trip; any changed item, changed domain,
   reordered items or removed signature fails verification.
4. **Route.** `handleProtocolRequest` serves the cached signed feed when the setting is
   on and the identity is present. Otherwise it returns `null` (plain 404). The response
   type is `application/feed+json`, with `ETag` / 304.
   Files: `src/server/protocol.ts`, `src/core/constants.ts`. Check: feature test with
   the feed on, off, and on without a domain. The 304 path is covered too.
5. **Notes and spec.** `.agents/memory/wire-protocol.md` (it lists "exactly three
   endpoints", which becomes four), `manifest-signing.md` (the feed is signed with the
   same key but covers different bytes) and `ports-paths.md` for the new setting. Write
   the missing "Peer Discovery" section in `docs/architecture/technical-spec.md`.

## Open questions

- **Listing other nodes.** v1 lists only what this node holds. Should items also list
  the peers from `peers.json` (where it pulled from)? This is what makes chaining
  feeds possible. Those addresses are already public on 22123, but listing them spreads
  them further than their operators chose. If listed, they're covered by the signature
  as claims made by this domain.
- **Size.** Is there a cap on items, or does it just list everything the node carries?

## To think about

Notes only. Nothing here has been decided yet.

- **ETag.** A standard HTTP header that tags one exact version of a response. The client
  sends the tag back (`If-None-Match`), and if nothing changed the server answers with an
  empty `304 Not Modified` instead of the whole feed. That keeps frequent polling cheap.
  The tag would be the SHA-256 of the signed feed bytes, the same idea as a blob's hash.
  The ETag is not security. The signature is.
- **A file vs building the feed on each request.** The leaning is toward a file. The
  command that changes what the node carries (`mirror`, `unmirror`, maybe `gc` /
  `publish`) writes `<storage>/neusnet.peers.feed.json` atomically, and the daemon only
  serves it.
  - Why: `mirror` runs in its own CLI process, so the daemon doesn't see changes. It's
    signed once per change instead of once per request. It matches how the manifest is
    already served. Any static web server could serve it too.
  - What it would need: one shared `writeFeed(storageRoot)` called by every
    state-changing command, a rebuild on daemon startup, and no writing or serving when
    `NEUS_PEERS_FEED` is off. The "Serving" paragraph above would then change.
