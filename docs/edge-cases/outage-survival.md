# Neusnet: Surviving the "Splinternet" & Global Outages

## The Problem: The Single-Point-of-Failure Web
The modern web (HTTP/SSL/DNS) is fragile because it is **location-addressed**.
- If `netflix.com` is down, your local copy of a video is useless because the browser can't "reach" the authority.
- If the Certificate Authority (CA) or DNS server is unreachable, your browser refuses to trust the local data even if the bits are identical.

---

## The Neusnet Solution: content-Centric Trust
Neusnet survives global outages by decoupling **Integrity** from **Transport**.

### 1. Cryptographic Sovereignty
In Neusnet, trust is moved from the **Connection** (SSL) to the **Content** (Ed25519).
- **The Web**: Trust is based on a certificate signed by a third-party authority.
- **Neusnet**: Trust is established when the received bits match the hash in the manifest, and the manifest is verified against the author's public identity.
- **Outcome**: A Neusnet node can verify data received via a LAN cable, a USB drive, or a localized mesh network with the same level of security as a global fiber connection.

### 2. Manifest Persistence
Because the `neusnet.manifest.json` manifest is a standalone, signed file, it acts as a **Portable Root of Trust**.
- Once a node has successfully fetched and cached a manifest, it knows the "State of the World" for that domain.
- If the internet goes out, the node can still verify any blob it encounters as long as that blob matches a hash in its local manifest.

### 3. Local Discovery (mDNS)
When the "Wide Area Network" (Internet) is down, Neusnet switches to the "Local Area Network" (LAN).
- **mDNS/Bonjour**: Nodes broadcast their presence: *"I am mirroring example.net on this LAN IP."*
- **Peer-to-Peer Sync**: Other local nodes can fetch updates and blobs at 1Gbps+ speeds without a single byte crossing the ISP's border.

---

## Practical Scenarios

### Scenario A: The Remote Expedition
A research team in Antarctica has a high-latency, expensive satellite link.
1. One "Leader" node syncs the latest datasets once a day.
2. 50 other researchers mirror from the "Leader" over the local Wi-Fi.
3. **Bandwidth saved**: 98%. **Reliability**: Total.

### Scenario B: The National Firewall / Outage
In a localized internet shutdown:
1. Users who already have the `neusnet.json` manifest can continue to share and verify files amongst themselves.
2. The protocol "heals" the missing connection by turning every local node into a mini-origin server.

### Scenario C: The Offline Intranet
A corporate or military intranet can run Neusnet without **any** connection to the global DNS or CA infrastructure.
1. Distribute Public Keys via internal policy.
2. Nodes verify content hashes directly.
3. No "Self-signed certificate" warnings or CA renewal stress.

---

## Philosophical Conclusion
Neusnet turns the internet from a **tree** (where the root can be cut) into a **forest** (where individual clusters of trees remain a functioning ecosystem even if the roads between them are closed).
