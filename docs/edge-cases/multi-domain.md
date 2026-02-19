# Neusnet: Multi-Domain Hosting (The Virtual Host Problem)

## The Question: One Node, Many Identities?
Can a single Neusnet server daemon serve content for multiple independent domains (e.g., `alice.neus` and `bob.neus`) simultaneously?

---

## 1. The v1.0 Simplification: 1 Node = 1 Domain
For the initial implementation, Neusnet assumes a **One-to-One mapping**.
- The server identity (private key) and the manifest are tied to the specific domain defined in the `NEUSNET_DOMAIN` environment variable.
- This simplifies discovery: the IP address of the node is the authoritative source for that single domain.

---

## 2. The Edge Case: Virtual Hosting
In the future, a "Relay" or "Mega-Node" might want to host multiple manifests.

### Implementation Challenges:
- **Storage Isolation**: How do we separate `alice/neusnet.manifest.json` from `bob/neusnet.manifest.json` if they share the same `~/neus/pool`?
- **Request Routing**: When a client requests `GET /.well-known/neusnet.manifest.json`, how does the server know which domain the client is looking for? (Solution: Use the HTTP `Host` header, just like traditional Apache/Nginx virtual hosts).
- **Signing Delegation**: The node would need multiple private keys (one per domain) or a way for publishers to "pre-sign" their manifests before uploading them to the relay.

---

## 3. Protocol Philosophy: Decentralization vs. Centralization
Allowing multi-domain hosting on a single node makes the protocol more efficient, but it also creates "Central Points of Failure."
- If the node hosting 100 domains goes down, all 100 domains disappear from the network.
- **The Neusnet Answer**: While we *can* support multi-hosting via the `Host` header, our CLI defaults to the "One Node, One Domain" model to encourage a truly distributed architecture where every site is its own independent sovereign entity.
