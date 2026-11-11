# Neusnet Encryption Protocol

> **Status:** Not built. Nothing in `src/` implements encryption yet; this is the planned design.

## 1. Overview
Neusnet shifts security from **Policy-based** (server-side authentication) to **Capability-based** (client-side encryption). Data is protected by encryption rather than by access checks on a server, so private data stays private to everyone except the key-holder, even across the federation.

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
- **Operator Blindness**: Edge Server operators host ciphertext they cannot read. Whether that limits their legal responsibility depends on the jurisdiction; the protocol makes no such promise.
- **Compromised Mirrors**: A malicious or compromised Edge Server holds only ciphertext and no keys. It can keep that ciphertext indefinitely, so a future break of the cipher or a leaked key still exposes it (Harvest Now, Decrypt Later).

## 4. On-the-Fly Decryption (The Client)
Decryption happens exclusively at the edge—within the user's local Neusnet CLI or Subscriber Daemon.
1. **Passphrase Injection**: The user provides a passphrase to their local instance.
2. **Key Derivation**: The daemon derives the required AES-256 symmetric key using the `salt` from the manifest and the user's passphrase.
3. **In-Memory Unlocking**: As files are requested via the virtual filesystem, the daemon decrypts the data packets in-memory. The cleartext never touches the persistent storage of Edge Servers.

## 5. Security Properties
- **End-to-End Privacy**: Data remains ciphertext throughout its entire residence and transit across the federation.
- **No Central Auth**: Access is decentralized; anyone with the key can unlock the data, regardless of their identity or location.
- **Lost Key, Lost Data**: If the owner loses the passphrase, the data cannot be recovered. There is no reset.
