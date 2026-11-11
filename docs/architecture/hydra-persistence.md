# Persistence Through Mirroring

> **Status:** Partly built. A node serves the domains it mirrors, and `neus mirror --peer` fetches through it while the origin is offline (`test/feature/manifest_relay.test.ts`). Not built: looking up a dead domain's last known hash across the federation (§ 3) and adopting another site's hashes into your own manifest (§ 4).

## 1. No Single Point of Failure
Information of historical or scientific value should not depend on a single server. The web treats a URL as a pointer to one server; Neusnet treats a domain as the signer of a manifest, and the content it names lives as content-addressed blobs on every node that mirrors it.

---

## 2. Mirroring as Redundancy
When a piece of data is published:
1. **The Origin**: Signs the manifest.
2. **The Mirror**: Replicates the data it chooses to carry.
3. **Survival**: If the origin goes offline, is censored or loses its infrastructure, the data stays reachable by its **content hash** on any mirror that holds it.

### Surviving the Origin
If the original domain goes away, the content survives on every node that mirrored it. This protects it against **link rot** and against takedown at the origin, for as long as at least one mirror keeps it.

---

## 3. Addressing by Content, Not Location
The early web built links on **location** (e.g., `server.com/file.pdf`) rather than **content**. When the server goes away, the link breaks.

Neusnet separates the two:
- **Discovery**: DNS provides a human-readable entry point.
- **Verification**: SHA-256 provides a location-independent ID.

When a link is followed:
1. If the domain is alive, the client finds the content's current hash.
2. If the domain is dead, the client could look up the last known hash for that path in the federation and in its own local pool (not built).

---

## 4. Scientific & Historical Integrity
SHA-256 content addressing makes published content tamper-evident:
- A dataset cannot be silently updated without changing its hash.
- A document cannot be edited after the fact without invalidating the manifest signature.

A university, a library or a private archive could adopt a collection from another site by adding those hashes to its own signed manifest (not built).

---

## 5. The Trade-off
Publishers give up the ability to delete content once it is mirrored, in exchange for content that can outlive its origin.

Once a hash is signed and mirrored, it stays available for as long as some Edge Server or curator keeps it. Publish accordingly (see [data permanence](../ux/data-permanence.md)).

---

## Summary for Contributors
When building features like mirroring and manifest diffing, prioritize **ease of adoption**: it should be simple for one Edge Server to mirror another domain's content, so that content can outlive its original host.
