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
- **Go through `src/core/keys.ts`, never import `@noble/ed25519` directly.** v3's sync `sign`/`verify`/`getPublicKey` throw `hashes.sha512 not set` unless the hook is filled; `keys.ts` sets it (Bun `CryptoHasher`) on import and is the only module that touches the library.
- **Soft limits** (warn only, don't hard-fail): 50 buckets/domain, 50k files/bucket (~10MB JSON), 500k files/domain.

Constants (`src/core/constants.ts`): `SPEC_VERSION = "1.0"`, manifest served at `/.well-known/neusnet.manifest.json`, filename `neusnet.manifest.json`, default MIME `application/octet-stream`.

See [[key-invariants]] for the sign-content-not-filenames rule and [[cas-storage]] for blob hashing.
