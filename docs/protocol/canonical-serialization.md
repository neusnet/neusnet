# Protocol: Canonical Serialization

## Overview
In the Neusnet protocol, signatures and hashes must be deterministic. Because JSON does not guarantee key order, **Canonical Serialization** is required to ensure that two different machines processing the same data always produce the exact same byte-array.

## The Rule: RFC 8785 (JCS)
Signed JSON is serialized with the [JSON Canonicalization Scheme (RFC 8785)](https://www.rfc-editor.org/rfc/rfc8785). In practice:

- **Key order**: all keys in every object (including nested objects) are sorted by their **UTF-16 code units**, compared as plain numbers. This is *not* alphabetical or locale order. `localeCompare`, `Intl.Collator` and case-insensitive sorts all produce different orders on different machines. For example, `"B" < "_" < "a" < "é"`.
- **No whitespace** between tokens.
- **Numbers** use the ECMAScript number-to-string format (`4.50` → `4.5`, `1E30` → `1e+30`).
- **Strings** use minimal JSON escaping, and output is **UTF-8**.
- **Arrays keep their order.** The protocol sorts arrays itself before signing (for example, buckets by `id`), using the same code-unit order.

For example:
```json
{
  "domain": "example.com",
  "spec_version": "1.0"
}
```
Is valid, while:
```json
{
  "spec_version": "1.0",
  "domain": "example.com"
}
```
Is invalid for signing, even though it represents the same data.

## Implementation: `canonicalStringify`
In `src/core/manifest.ts`, a recursive sorter is implemented that:
1.  Recursively sorts all keys in an object with `compareProtocolStrings` (`<`/`>`, i.e. UTF-16 code-unit order).
2.  Preserves array order (arrays are already ordered by the protocol logic).
3.  Uses `JSON.stringify` on the sorted result.
4.  Converts the string to a `Uint8Array` (UTF-8).

## Why this matters
The `content` of a Manifest is signed using Ed25519. If a relay or a peer re-orders the keys in the JSON (which many libraries do automatically), the signature verification will fail, even if no data was changed. Determinism is the foundation of the protocol's trust model.

**Note on Shards**: This canonicalization only applies to the **Root Manifest**. Directory indices (shards) have transitioned to a [Binary Index](binary-indices.md) format using FlatBuffers, which are binary-deterministic by design.
