# Protocol: URI Resolution

## Scheme: `neus://`
The Neusnet protocol uses the `neus://` scheme to identify resources in a decentralized, location-independent way.

Format: `neus://<domain>/<path>`

## Resolution Flow
1.  **Domain Resolution**: The `domain` is mapped to a public key (via DNS TXT records or local cache).
2.  **Manifest Retrieval**: Every domain has one signed manifest, fetched from `/.well-known/neusnet/domains/<domain>/manifest.json` on any node that carries it.
3.  **Bucket Mapping**: The `path` is checked against the `buckets` listed in the manifest to find the correct shard.
4.  **Shard Lookup**: The bucket points to an `index_hash`. This hash is retrieved from the CAS pool as a [Binary Index](binary-indices.md) blob.
5.  **File Resolution**: The `path` is resolved within the binary `BucketIndex` to find the specific content hash.

## Special Characters: The '#' Hack
Standard URL parsers treat the `#` character as a client-side fragment. In the Neusnet protocol, `#` is a valid character for file and folder names (e.g., `Ticket #123.pdf`).

The `parseProtocolUri` logic in `src/core/resolve.ts` explicitly "re-glues" the fragment back to the path to ensure that protocol resources are resolved with full fidelity.

## Decoding
All virtual paths are stored as plain text but must be handled as **Percent-Encoded** when traversing through standard Web Gateways to maintain compatibility with modern browser security.
