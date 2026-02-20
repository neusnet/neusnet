# Neusnet Encryption Protocol: Cryptographic Autonomy

## 1. Overview
Neusnet shifts security from **Policy-based** (Server-side authentication) to **Capability-based** (Sovereign encryption). In this model, data is protected by mathematics rather than gatekeepers. This ensures that even in a Federated Federation, private data remains private to everyone except the key-holder.

## 2. The Private Bucket Model
The protocol allows specific buckets to be flagged for encryption. When a bucket is encrypted, its contents (files and metadata) are transformed into ciphertext *before* being published to the mesh.

### Manifest Representation
As defined in Protocol Session 9, encrypted buckets include a specific `encryption` metadata block:

```json
 {
  "id": "private-docs",
  "path": "/docs",
  "encryption": {
    "algorithm": "aes-256-gcm",
    "salt": "a7f...2d",
    "hint": "Thesis backup"
  },
  "files": [...]
 }
```

### Components
- **id**: The logical identifier for the bucket.
- **path**: The virtual namespace within the domain.
- **algorithm**: `aes-256-gcm` (Authenticated symmetric encryption). This provides both confidentiality and integrity verification.
- **salt**: High-entropy data used for key derivation (e.g., via PBKDF2 or Argon2) to prevent pre-computation/rainbow table attacks.
- **hint**: A non-sensitive user-provided string to assist in passphrase recovery.

## 3. Blind Mirroring (The Federation)
The federation operates on a **Zero-Knowledge** principle, often referred to as "Blind Mirroring":
- **Edge Servers**: Download, store, and serve ciphertext blobs.
- **Liability Shield**: Because they host encrypted data, Edge Server operators have no knowledge of (and thus no editorial responsibility for) the contents.
- **Zero-Trust**: The data is secure even if an Edge Server is malicious or compromised, as they do not possess the decryption keys.

## 4. On-the-Fly Decryption (The Client)
Decryption happens exclusively at the edge—within the user's local Neusnet CLI or Subscriber Daemon.
1. **Passphrase Injection**: The user provides a passphrase to their local instance.
2. **Key Derivation**: The daemon derives the required AES-256 symmetric key using the `salt` from the manifest and the user's passphrase.
3. **In-Memory Unlocking**: As files are requested via the virtual filesystem, the daemon decrypts the data packets in-memory. The cleartext never touches the persistent storage of Edge Servers.

## 5. Security Properties
- **End-to-End Privacy**: Data remains ciphertext throughout its entire residence and transit across the federation.
- **No Central Auth**: Access is decentralized; anyone with the key can unlock the data, regardless of their identity or location.
- **Digital Dust Failure**: If the original owner loses the decryption key, the data is rendered permanent "digital dust"—mathematically impossible to recover, which is a feature of sovereign privacy.
