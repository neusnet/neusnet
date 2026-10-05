# Known issues — determinism & signing

Backlog of fixes found during a review of the serialization / signing / Merkle
path. Nothing here is a live bug for same-runtime (Bun ↔ Bun) peers; the risk is
cross-implementation interop and untested corners. Ordered by severity.

## Not planned

### C1 — Filename sort uses UTF-16 code-unit order, not UTF-8 byte order

**Status:** not a bug for Neusnet as it stands — every peer runs this Bun code, so all
peers sort the same way. It only matters if a non-JS implementation is ever written; none
is planned. Kept here so the trade-off is on record.

`compareProtocolStrings` (`src/core/utils/paths.ts:40`) compares with JS `<`/`>`,
which is UTF-16 code-unit order. It is used to sort **directory entries by
`name`** (`src/core/manifest.ts:87`, `createBucketIndex`) and **buckets by `id`**
(`src/core/manifest.ts:43`) — both derived from user-controlled filenames.

For any filename containing a **supplementary-plane** character (U+10000+, e.g.
emoji, rare CJK), UTF-16 order disagrees with UTF-8 byte order:

- `.jpg` (UTF-8: `EE 80 80`) vs `😀.jpg` (U+1F600, UTF-8: `F0 9F 98 80`)
- UTF-8 byte order: `` < `😀`
- JS `<` (UTF-16, first unit `0xD83D`): `😀` < `` — **opposite**

Impact: two Bun peers agree (both use UTF-16), but a non-JS implementation
sorting by UTF-8 bytes produces a different entry order → different index hash →
different Merkle root → **silent network fork** on directories containing such
filenames. Breaks any "byte-identical across implementations" claim.

The existing comment on the function ("avoid locale-dependent behavior") is
correct but conflates *locale-independent* with *byte-order*. It is the former,
not the latter.

**If a second implementation is ever pursued:** either specify UTF-16 code-unit order
(what the code does, and what RFC 8785 already requires for JSON keys) so other
implementations match it, or switch the comparator to UTF-8 bytes (`TextEncoder`,
byte-by-byte) — a breaking change to every affected index hash.

**Guard:** no test covers this — every determinism vector is ASCII. Add one
emoji-filename vector to `test/integrity/protocol_stability.test.ts` (or the
manifest test) that pins the resulting entry order, so the suite fails forever if
the comparator regresses.

## Low

### L1 — `canonicalStringify` has no non-ASCII vector

`JSON.stringify` emits raw UTF-8 for non-ASCII (no `\u` escaping). Deterministic
within JS but untested, and it interacts with C1. Add one golden-byte vector with
a Unicode key/value to `test/integrity/protocol_stability.test.ts`.

### L2 — Manifest signature rejection on load is not proven by a test

`loadManifest` (`src/core/manifest.ts:126`) only does `file.json()`. The Merkle
suite proves *index-hash* tampering throws; nothing proves that a manifest whose
`content` was altered (valid structure, now-invalid signature) is rejected at
resolve time. Confirm the signature-verification path is actually enforced, and
add a test that tampers `content` and asserts rejection.
