---
name: manifest-signing
description: How manifests are canonicalized and Ed25519-signed — only the inner content block is signed, key order is normalized
metadata:
  type: reference
paths:
  - "src/core/manifest.ts"
  - "src/core/constants.ts"
  - "src/core/keys.ts"
---

# Manifest & Signing

Back to the [index](MEMORY.md).

`src/core/manifest.ts`. Manifest shape: `{ spec_version, domain, signature (hex), content }` where `content = { metadata: {title, timestamp, updated}, buckets[], relays[] }`.

- **`canonicalStringify(obj)`** → UTF-8 JSON with every object's keys in lexicographic order (`compareProtocolStrings`), so signatures are byte-stable regardless of insertion order. `canonicalJson` emits the text directly instead of building a sorted object: a JS object always enumerates integer-like keys (`"9"` before `"10"`) first, and assigning a `__proto__` key sets the prototype (which would let it be injected without breaking the signature). Otherwise matches `JSON.stringify` (honors `toJSON`, e.g. `Date` → ISO string; drops `undefined` members). Used everywhere a manifest/index/ledger is written or signed.
- **Only the inner `content` block is signed** (Ed25519 via `signMessage`, `@noble/ed25519`), then stored as hex in `signature`. Buckets are sorted by `compareProtocolStrings(a.id, b.id)` before signing for determinism.
- **The domain is the trust anchor.** The verifying key comes from the `_neusnet.<domain>` TXT record (`v=neus1; k=<64 hex>`), resolved by `resolveDomainKey` in `src/core/keys.ts` — never from the manifest or the peer. `parsePublicKeyHex` rejects anything that isn't exactly 32 bytes (also used for `--key`). DNS answers are trusted as-is (no DNSSEC).
- **`domain` is outside the signed block**, so `fetchAndVerifyManifest` (`src/core/mirror.ts`) rejects a manifest whose `domain` differs from the requested one — even with `skipVerify`, since mirror storage and subscription paths are built from it.
- **Go through `src/core/keys.ts`, never import `@noble/ed25519` directly.** v3's sync `sign`/`verify`/`getPublicKey` throw `hashes.sha512 not set` unless the hook is filled; `keys.ts` sets it (Bun `CryptoHasher`) on import and is the only module that touches the library.
- **Soft limits** (warn only, don't hard-fail): 50 buckets/domain, 50k files/bucket (~10MB JSON), 500k files/domain.

Constants (`src/core/constants.ts`): `SPEC_VERSION = "1.0"`, own manifest served at `/.well-known/neusnet.manifest.json` (`MANIFEST_PATH`), any carried domain's at `/.well-known/neusnet/<domain>/manifest.json` (`manifestRelayPath`, marked by `MANIFEST_RELAY_HEADER`; see [[wire-protocol]]), filename `neusnet.manifest.json`, default MIME `application/octet-stream`.

See [[key-invariants]] for the sign-content-not-filenames rule and [[cas-storage]] for blob hashing.
