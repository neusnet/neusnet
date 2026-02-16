# Autonomous Privacy: The Neusnet Encryption Model

In traditional web architectures, private data is protected by **Authentication** (Gatekeeping). In Neusnet's decentralized mesh, we move toward **Native Encryption** (Capability).

## 1. The Problem with Traditional Authentication
Standard authentication (Username/Password) requires a **Central Authority** to:
1. Store a database of identities.
2. Validate credentials on every request.
3. Act as a "Gatekeeper" that can be subpoenaed, hacked, or shut down.

In a Peer-to-Peer mesh, there is no "Central Authority." If Node A mirrors data for Node B, Node A would need Node B's user database to verify passwords—creating a massive privacy leak.

## 2. The Neusnet Solution: Blind Mirroring
Instead of asking "Who are you?" (Identity), Neusnet asks "What can you unlock?" (Capability).

### The "Blind Carrier" Workflow
1. **Encryption at Source (The Publisher):**
   The owner encrypts all files using a symmetric key (AES-256-GCM) *before* publishing. The Merkle Root is calculated from the **encrypted** bytes.

2. **Zero-Knowledge Hosting (The Mesh):**
   Mirror nodes download and host the encrypted blobs. Because the data is ciphertext, the mirrors have **Zero Knowledge** of the content.
   - **Benefit:** This provides a "Liability Shield" for hosters and ensures total privacy even if a node is compromised.

3. **On-the-Fly Decryption (The Gateway):**
   Only the end-user (or their authorized daemon) possesses the decryption key. The local Neusnet Daemon decrypts the data in-memory only when serving it to the browser.

## 3. Comparative Advantage

| Feature | Traditional Auth | Cryptographic Autonomy |
| :--- | :--- | :--- |
| **Trust Model** | Trust the Server | Trust the Math |
| **Storage** | Cleartext on Server | Ciphertext on Mesh |
| **Gatekeeper** | Central Admin | The Key-holder |
| **Failure Mode**| Data Leak if Hacked | "Digital Dust" if Key Lost |
| **Privacy** | Middlemen see data | No one sees data |

## 4. Protocol Implementation
The `neusnet.manifest.json` is updated to include an `encryption` metadata block within a bucket.

```json
{
  "id": "personal-vault",
  "path": "/vault",
  "encryption": {
    "enabled": true,
    "algorithm": "aes-256-gcm",
    "hint": "Thesis backup (Primary Key)"
  },
  "files": [...]
}
```

## 5. Summary for Thesis
Neusnet replaces the **Policy-based Security** of the old web (which relies on humans and servers) with **Mathematics-based Security** (which relies on cryptography). This ensures that data ownership remains with the creator, even when the data is physically stored on dozens of stranger's machines across the mesh.

## 6. Access Control & Node Visibility

While encryption protects the *content*, **Visibility Control** handles the *existence* of the node itself in the mesh. This is managed via a local node configuration and a peer whitelist.

### Node Visibility Settings
The daemon supports three primary exposure modes:
- `public`: The node is fully visible to the mesh. It responds to all discovery pings and manifest requests.
- `private`: The node is a "Black Hole" to strangers. It only responds to discovery and manifest requests from **Whitelisted Trusted Peers**.
- `local`: The node never leaves the local network (mDNS only). It does not announce itself to public relays.

### The Whitelisted Trusted Peers Model
To implement the `private` mode, the node maintains a local `whitelists.json` containing the **Public Keys** of authorized peers.
- **Mutual Handshake**: When a peer connects, they must provide a signature proving they own a Public Key in the whitelist.
- **Stealth Mode**: Peers not in the whitelist receive no TCP response or a generic "404 Not Found" manifest, effectively making the node invisible to crawlers and harvesters.
- **Private Social Cloud**: This mode turns Neusnet into a private mesh for friends and family, where data is shared without ever touching the public internet's index.
