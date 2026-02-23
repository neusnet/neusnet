# Handling Malicious Mirrors

## 1. The Threat Model
In a decentralized protocol like Neusnet, the assumption is that any node serving content (a "mirror") might be indifferent, incompetent, or explicitly malicious.

### Attack Vectors:
- **Corrupt Payload**: Serving bits that don't match the hash.
- **Manifest Manipulation**: Attempting to swap files in a signed directory.
- **Timestamp/Rollback Attacks**: Serving a valid but extremely outdated manifest to hide recent updates (e.g., serving version 1 when version 5 is current).
- **Selective Omission**: Refusing to serve specific files while appearing to host the rest (censorship).

## 2. Neusnet Defenses

### A. Integrity via CAS (Content-Addressable Storage)
Because every file in Neusnet is addressed by its SHA-256 hash, a mirror **cannot** modify the contents of a file without changing its address.
- **Enforcement**: Clients must verify `hash(downloaded_content) == expected_hash`. If they don't match, the data is discarded, and the mirror is flagged.

### B. Authenticity via Signed Manifests
A mirror could try to create a fake `neusnet.json` mapping a name (e.g., `paper.pdf`) to a malicious hash.
- **Enforcement**: The `neusnet.json` contains a payload and a signature. The client verifies the signature against the author's public key. If the signature fails, the entire manifest is invalid.

### C. Structure Preservation (Canonicalization)
Mirrors might try to reorder the manifest to make verification difficult or to hide entries.
- **Logic**: Neusnet requires manifests to be stored in a deterministic, lexicographically sorted format (using binary operators, never `localeCompare`). This ensures that the signed data and the verified data are identical byte-for-byte.

## 3. Handling Omission & Availability
Integrity is guaranteed by math; availability is encouraged by protocol.

- **Multi-source Resolution**: Since the file hash is known from the signed manifest, the client can fetch the same block from *any* available mirror.
- **Censorship Resistance**: If Mirror A refuses to serve a block, the client simply asks Mirror B. As long as at least one honest mirror exists, the content is accessible.
