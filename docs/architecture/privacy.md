> **Status:** Not built. Nothing in `src/` implements encryption or the visibility modes below yet; this is the planned design.

In traditional web architectures, private data is protected by **Authentication** (Gatekeeping). In Neusnet's federated architecture, the shift is toward **Native Encryption** (Capability).

## 1. The Problem with Traditional Authentication
Standard authentication (Username/Password) requires a **Central Authority** to:
1. Store a database of identities.
2. Validate credentials on every request.
3. Act as a "Gatekeeper" that can be subpoenaed, hacked, or shut down.

In a Federated Edge-to-Edge network, there is no "Central Authority." If Edge Server A mirrors data for Edge Server B, Server A would need Server B's user database to verify passwords, which would expose that database to every mirror.

## 2. Blind Mirroring
Instead of asking "Who are you?" (Identity), Neusnet asks "What can you unlock?" (Capability).

### The "Blind Carrier" Workflow
1. **Encryption at Source (The Publisher):**
   The owner encrypts all files using a symmetric key (AES-256-GCM) *before* publishing. The Merkle Root is calculated from the **encrypted** bytes.

2. **Zero-Knowledge Hosting (The Edge Servers):**
   Mirroring servers download and host the encrypted blobs. Because the data is ciphertext, the edge servers have **Zero Knowledge** of the content.
   - **Benefit**: Operators can't read what they host, and a compromised node leaks only ciphertext. Ciphertext kept today may still be broken later (Harvest Now, Decrypt Later; see [data permanence](../ux/data-permanence.md)).

3. **On-the-Fly Decryption (The Client):**
   Only the end-user (Client) possesses the decryption key. The local Neusnet CLI/Daemon decrypts the data in-memory only.

## 3. Comparative Advantage

| Feature | Traditional Auth | Cryptographic Autonomy |
| :--- | :--- | :--- |
| **Trust Model** | Trust the Server | Trust the Math |
| **Storage** | Cleartext on Server | Ciphertext on Mesh |
| **Gatekeeper** | Central Admin | The Key-holder |
| **Failure Mode**| Data Leak if Hacked | Data Unrecoverable if Key Lost |
| **Privacy** | Middlemen see data | Only key-holders see data |

## 4. Protocol Implementation
The `manifest.json` is updated to include an `encryption` metadata block within a bucket.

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

While encryption protects the *content*, **Visibility Control** handles the *existence* of the Edge Server itself.

### Edge Server Visibility Settings
The server supports three exposure modes:
- `public`: Visible to the global federation. Responds to all manifest requests on Port 22123.
- `private`: Invisible to strangers. Only responds to manifest requests from **Whitelisted Trusted Servers**.
- `stealth`: Only allowing connections from specific source IPs (Admin-defined).

### The Whitelisted Trusted Server Model
To implement `private` mode, the server maintains a local whitelist of **Public Keys** of authorized mirroring servers.
- **Mutual Handshake**: When a server attempts to mirror, it must provide a signature proving it owns a Public Key in the whitelist.
- **Stealth Mode**: Unauthorized servers receive no TCP response or a "404 Not Found" manifest, effectively making the data "Dark" to crawlers.
