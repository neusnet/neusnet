# Neusnet Pre-flight Audit: Risks & Release Readiness

This document outlines the professional "Pre-flight Critique" of Neusnet v1.0-alpha, specifically addressing the risks of releasing the protocol to the open internet in its current state.

---

## 1. Runtime Environment: Bun
**Status:** Viable, but architectural lock-in.

### Risks
- **Ecosystem Maturity:** Bun is significantly younger than Node.js. While performance is superior, distributing a daemon that relies on `Bun.file` and `Bun.serve` means users must have the Bun runtime installed.
- **Platform Compatibility:** Bun's support for exotic ARM architectures or older enterprise kernels is still evolving.

### Mitigation
- **Executable Distribution:** Use `bun build --compile` to distribute a single, static binary. This removes the "Bun dependency" for the end-user.
- **Dockerization:** Provide a standard OCI container to eliminate "Works on my machine" issues during the initial open release.

---

## 2. Metadata Scaling & Adversarial JSON
**Status:** The "Ticking Time Bomb."

### Risks
- **Denial of Service (DoS):** Neusnet currently relies on a single, monolithic JSON manifest. An adversarial publisher can create a manifest with 100,000+ tiny/empty files. This results in a 30MB+ JSON payload.
- **Memory Spikes:** `JSON.parse` is a synchronous, blocking operation. Parsing an adversarial manifest can block the daemon's event loop and trigger "Out of Memory" crashes on low-powered devices (Raspberry Pis, mobile clients).

### Mitigation
- **Enforce Thresholds:** Turn the warnings in `GUARDRAILS.md` into hard errors during the verification phase. Reject manifests exceeding 10MB or 20,000 entries.
- **Streaming Parsers:** Transition from `JSON.parse` to a streaming JSON parser for the Mirroring service to handle large manifests without loading the whole string into RAM.

---

## 3. The "HNDL" Responsibility (Harvest Now, Decrypt Later)
**Status:** Social & Legal Risk.

### Risks
- **Permanence Perception:** Users are conditioned by "The Cloud" to believe "Delete" is absolute. In Neusnet's P2P model, "Unpublishing" only stops the origin from seeding.
- **The Mesh Effect:** If a mirror node has already fetched a file, it exists in the mesh indefinitely. This can lead to legal complications for publishers who accidentally share sensitive data.

### Mitigation
- **CLI Education:** The `publish` command must include an explicit disclosure: *"⚠️ Mirrored content cannot be forcibly deleted from the network. Proceed?"*
- **Sovereign Deletion:** Emphasize the "Orphan Audit" feature, where users are empowered to clean their own disks, even if the protocol cannot "force" a node to delete data.

---

## 4. Identity & Key Management
**Status:** Education Constraint.

### Risks
- **Irrecoverability:** Tying identity to DNS is intuitive, but losing the Ed25519 private key is irreversible. Users who lose their key lose control of their domain's content forever.
- **The "DNS Lag" Trap:** Users may not understand that updates to their identity (rotating keys via DNS TXT) can take hours to propagate (TTL), leading to temporary "Invalid Signature" errors.

### Mitigation
- **Paper Backups:** Force the `keygen` command to display a "Mnemonic" or an explicit warning to print/save the private key in a secure location.
- **TTL Awareness:** The identity resolver should warn users if it detects a mismatch between a local key and a cached DNS record that is nearing expiration.

---

## Conclusion: "Should we release?"

**Verdict: YES, with Alpha labeling.**

Neusnet's simplicity—mapping DNS to Content-Addressed Storage—is its greatest defense against the complexity that killed previous P2P projects (IPFS/BitTorrent). However, releasing to the "Open" requires transitioning from a "Cooperative Tool" (where we assume all users are friendly) to an "Adversarial Protocol" (where we assume the network is hostile).

### Priority for "Beta" Milestone:
1. **Binary Shifting:** Prototype a binary manifest format (Protobuf/MessagePack) for manifests > 5MB.
2. **Hard Limits:** Implementation of the hard-error guardrails to prevent manifest-bombing.
3. **Disclosure UI:** Explicit terminal warnings during the `publish` lifecycle.
