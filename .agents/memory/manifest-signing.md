---
name: manifest-signing
description: How manifests are canonicalized and Ed25519-signed — only the inner content block is signed, key order is normalized
metadata:
  type: reference
paths:
  - "src/core/manifest.ts"
  - "src/core/constants.ts"
---

# Manifest & Signing

Back to the [index](MEMORY.md).

`src/core/manifest.ts`. Manifest shape: `{ spec_version, domain, signature (hex), content }` where `content = { metadata: {title, timestamp, updated}, buckets[], relays[] }`.

- **`canonicalStringify(obj)`** → `TextEncoder().encode(JSON.stringify(sortObject(obj)))`. Sorts keys recursively so signatures are byte-stable regardless of insertion order. Sorted objects are null-prototype, so a `__proto__` key stays in the bytes instead of becoming a prototype (otherwise it could be injected into a manifest without breaking the signature). Used everywhere a manifest/index/ledger is written or signed.
- **Only the inner `content` block is signed** (Ed25519 via `signMessage`, `@noble/ed25519`), then stored as hex in `signature`. Buckets are sorted by `compareProtocolStrings(a.id, b.id)` before signing for determinism.
- **Soft limits** (warn only, don't hard-fail): 50 buckets/domain, 50k files/bucket (~10MB JSON), 500k files/domain.

Constants (`src/core/constants.ts`): `SPEC_VERSION = "1.0"`, manifest served at `/.well-known/neusnet.manifest.json`, filename `neusnet.manifest.json`, default MIME `application/octet-stream`.

See [[key-invariants]] for the sign-content-not-filenames rule and [[cas-storage]] for blob hashing.
