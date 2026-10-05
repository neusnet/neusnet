<div align="center">
  <img src="resources/img/neusnet-logo.png" width="400" alt="Neusnet Logo"><br>
  <small><i>Note: The figure represents an 17th-century British Royal Navy Captain.</i></small><br><br>

  <h1>Neusnet</h1>

  <i>"The world is hers, but she can share it with you."</i><br>

  <strong>The Domain-Anchored Content Distribution Protocol</strong><br><br>

  <img src="https://img.shields.io/badge/License-Apache_2.0-blue.svg" alt="License">
  <img src="https://img.shields.io/badge/Status-In_Development-orange.svg" alt="Status">
  <img src="https://img.shields.io/badge/Version-1.0.0--alpha-blue.svg" alt="Version">
  <img src="https://img.shields.io/badge/Default_Port-22123-77dddd" alt="Default Port">
</div>

---

*Officially pronounced "neus" (like "news") — because information is meant to be shared, not gatekept.*

---

## What Is Neusnet?

Neusnet is a **domain-anchored, federated content distribution protocol** that enables a domain name to function as a distributed filesystem.

It combines the **trust of DNS**, the **resilience of federation**, and the **simplicity of HTTP** into a protocol where:
- Domain ownership serves as identity (`neus://domain.com`)
- Popular content achieves priority distribution (Edge-to-Edge Federation)
- Cooperative Mirroring: LAN nodes mirror from Public Edges for local speed
- All data is verified cryptographically

**No blockchain. No tokens. No corporate control. Just the web, working right.**

---

## Why "Neus"?

The name carries a multilingual pun:

- **German "neu"** = "new" — Suggesting a new way for the web to work
- **English "news"** — Information spreading freely across the network
- **German reading "noise"** — Phonetically, "neus" (noys) sounds like "noise." This represents the "digital noise" of content-addressed blob transfers — thousands of data chunks resounding across server nodes, appearing as noise to observers but becoming a clear signal once reassembled by a subscriber.

While it is officially pronounced like "news" in English, the "noise" reading highlights the protocol's reality: a decentralized background hum of data distribution where trust turns noise into information.

The protocol scheme `neus://` is short, meaningful, and operates universally across any regional language.

---

## The Problem

**For Content Creators:**
- Hosting costs scale with popularity (success creates financial burden)
- Platforms exercise control to remove content or ban accounts
- Creators lack a sovereign distribution channel

**For Content Consumers:**
- Content disappears when servers go offline
- Popular downloads are slow (everyone hits the same server)
- No offline access without manual work

**For Communities:**
- Archiving requires expensive infrastructure
- Preservation depends on a few dedicated people
- Centralized platforms die and take content with them

---

## The Solution

Neusnet turns content distribution into a **collaborative grid**:

1. **Domain Owner** publishes files at `neus://example.com`
2. **Subscribers** choose what to mirror (all, some, or on-demand)
3. **The Network** automatically routes downloads between Edge Mirrors and the Origin
4. **Popular content** becomes faster and more resilient as more servers join the federation

```
Traditional Centralized Web:     Neusnet Cooperative Federation:

    [Origin]                     [Origin Domain]
       ↓                                ↓
    Everyone                  [Authorized Edge 1] ←───→ [Authorized Edge 2]
    downloads                  ↓ (WAN Pull)              ↓ (WAN Pull)
    from here            [LAN Node / Mirror]       [LAN Node / Mirror]
                               (Private)                 (Private)

(Slow, fragile)               (Fast, resilient, and collaborative)
```

---

## Quick Start

### Prerequisites

- **Bun** (Node.js/npm compatible runtime)
- **flatc** (FlatBuffers Compiler - required for protocol development)
- A domain name (for publishing)
- Basic command line knowledge

### Installation

```bash
# Install the Neusnet CLI
bun install -g neusnet

# Verify installation
neus --version
```

### Publishing Content

```bash
# 1. Initialize a node for a domain
neus init --domain yourdomain.com

# 2. Add the DNS Identity Record (from output)
# _neusnet.yourdomain.com TXT "v=neus1; k=YOUR_PUBLIC_KEY"

# 3. Publish a folder to a bucket (Merkle-DAG assembly)
neus publish ./docs --bucket public --at collection

# The content is now live at: neus://domain.com/public/collection/
```

### Subscribing & Mirroring

```bash
# Transfer a specific resource to the local disk
neus transfer neus://example.com/docs/report.pdf -o ./downloads/

# Mirror an entire domain to a local node
neus mirror example.com

# Build the virtual filesystem view
neus vfs --mirror example.com

# Content appears in:
~/neus/virtual/mirror/example.com/
```

---

## How It Works

### 1. Identity Through DNS

Domains prove ownership by publishing a public key in DNS:

```
_neusnet.example.com. IN TXT "v=neus1; k=HEX_PUBLIC_KEY"
```

### 2. Content Addressing

Files are stored by their SHA-256 hash, ensuring:
- Immutability (can't be changed without detection)
- Deduplication (same file = same hash)
- Integrity (corruption is immediately visible)

### 3. Signed Manifests

Domain owners publish a signed manifest on the daemon port:
```
http://example.com:22123/.well-known/neusnet.manifest.json
```

Clients verify:
- DNS public key matches manifest signature
- Manifest signature is valid (Ed25519)
- HTTPS certificate matches domain (when reachable via HTTPS)

### 4. Federated Fetching

When mirroring content:
- The local node downloads the manifest and sharded bucket indexes.
- All file data is requested via stateless HTTP GET requests.
- Port-forwarding is only required for Edge Servers acting as mirror sources.

### 5. Selective Mirroring

Choose how to interact with each bucket:

- **IGNORE** - Don't show these files
- **LAZY** - Show as virtual symlinks, download on-demand (Coming Soon)
- **MIRROR** - Proactively sync and serve to others

### 6. Infrastructure & Global Standards

#### The "De Facto" Protocol Port: 22123
The choice of `22123` is a deliberate act of **Independent Infrastructure Design**:
- **Non-Colliding**: Outside the standard ranges for databases, web servers, and development tools.
- **Institutional Signal**: Located in the IANA Registered Port range, signaling a dedicated network service.
- **Independent Strategy**: Establishing port `22123` to provide a clear signal for institutional firewalls.

---

## Architecture Overview

The protocol separates **Global Settings** (identity, private keys) from **Local Data** (blobs, caches).

- **Settings**: `~/.neus/` (Global configuration and signing keys)
- **Data (The Pool)**: `~/neus/` (The default storage root)

```
~/neus/
├── pool/              # Content-addressed storage
│   └── sha256/        # Files sharded by hash (ab/cd/ef/...)
├── mirror/            # Manifests and indexes of other domains
├── SUBSCRIPTIONS      # Subscription metadata
└── virtual/           # Symlinked user-facing filesystem
    └── mirror/
        └── domain.com/
            └── file.txt → ../../../pool/sha256/abc123...
```

**Key Insight:** Files in `virtual/` are just symlinks to hashes in `pool/`. The same file can appear in multiple places while only using disk space once.

---

## Use Cases

### 🎓 Academic Research
Universities publish datasets. Other institutions mirror them to provide local high-speed access for researchers. Knowledge flows freely without cloud egress bills.

### 🧪 Independent Researchers
Researchers release datasets at `uni.edu/archive/`. Fans and relays mirror the content. The institution's home server handles thousands of requests with near-zero overhead.

### 📚 Digital Archives
Community archives publish collections. Volunteers mirror what they care about. Content survives even if the original archive faces pressure or technical failure.

### 💾 Open Source Software
Developers publish releases directly. Contributors mirror binaries to edge nodes. Downloads get faster as projects become popular, with no reliance on centralized CDNs.

### 🗂️ Personal Publishing
Any domain owner can publish content. No paywalls or algorithms are required. Distribution follows the domain's own rules and sovereign identity.

---

## Project Status

**Current Phase:** Edge Federation (v1.0.0-alpha-vfs)

**Working:**
- ✅ Content-addressed pool storage with 3-level sharding
- ✅ Manifest generation with deterministic signing
- ✅ DNS-anchored identity verification
- ✅ Remote resource transfer & `mirror` sync
- ✅ Zero-copy VFS Bridge (Symlink-based)
- ✅ LAN Discovery (mDNS)

**In Progress:**
- 🚧 Background sync & automated polling
- 🚧 Garbage Collection (GC) for orphaned blobs
- 🚧 Selective syncing by bucket/folder

**Planned:**
- 📋 Web Dashboard/Explorer
- 📋 On-the-fly lazy hydration for VFS
- 📋 HTTP Range Request support

---

## Documentation

- **[Manifesto](./MANIFESTO.md)** - The vision and philosophy
- **[Future Outlook](./docs/future/ipv6-and-nat-death.md)** - IPv6 and the End-to-End Internet
- **[Technical Specification](./docs/architecture/technical-spec.md)** - Architecture and protocol details

---

## Technology Stack

- **Runtime**: Bun (Optimized for protocol performance)
- **Language**: TypeScript
- **Cryptography**: Ed25519 (via `@noble/ed25519`)
- **Transport**: Stateless HTTP/1.1 (Default Port 22123, configurable via NEUS_PORT)
- **VFS**: Symbolic link bridge (Zero-copy)

---

## Security

### What Neusnet Protects Against

- ✅ **Content Tampering** - Cryptographic hashes verify every blob
- ✅ **Impersonation** - DNS + signatures prove domain authority
- ✅ **MITM Attacks** - Manifest delivery is verified against DNS identity

### What Neusnet Does NOT Protect Against

- ❌ **Domain Hijacking** — DNSSEC support and registrar monitoring are recommended
- ❌ **Compromised Keys** — Private key protection is equivalent to sovereignty
- ❌ **Mirror DoS** - Always fallback to the origin server

---

## 🔐 Autonomous Privacy & The "HNDL" Warning

Neusnet enables direct content distribution without intermediaries, but requires the assumption of responsibilities inherent in a Federated system.

### ⚠️ The "Harvest Now, Decrypt Later" Reality
When publishing **Encrypted Buckets**, note:
- **Ciphertext is Permanent**: Once a mirror node acquires encrypted blobs, they are retained indefinitely.
- **Quantum Threat**: Data that is uncrackable today might become vulnerable to future compute capabilities.

### 🛡️ Local-First Best Practices
- **Public by Default**: Use Neusnet primarily for content that *should* be preserved by the world.
- **Data Governance**: Independence requires active stewardship of data and associated risks.

---

## FAQ

### Q: Do I need to port forward?
**A:** Not to pull content. End-users (Subscribers) utilize outbound HTTP. Open ports are only required when hosting an **Edge Server** for others to mirror from.

### Q: How is this different from Syncthing?
**A:** Syncthing is for personal sync between private devices. Neusnet is for **public distribution** to an unlimited federation of subscribers.

### Q: Why use HTTP Port 22123?
**A:** HTTP is utilized as a universal transport layer. A dedicated port (22123 by default, configurable via `NEUS_PORT`) ensures no conflict with standard website services while providing a clear signal for institutional firewalls.

---

## Getting Involved

Neusnet is **open source** and community-driven. Project participation from contributors, testers, and mirror operators is encouraged.

1. **Star this repo** - Help visibility.
2. **Join discussions** - Share ideas in GitHub Discussions.
3. **Submit PRs** - Code contributions welcome.

---

## License

Apache License 2.0 - See [LICENSE](./LICENSE) and [NOTICE](./NOTICE) for details

---

## Acknowledgments

Inspired by:
- **DNS** - 40 years of federated identity.
- **Usenet** - The original distributed newsgroups.
- **HTTP** - The universal transport that powers Neusnet.
- **Bun** - Powering the protocol at speed.

---

## ⚓ Symbolism and Design Philosophy

The Neusnet logo is not merely decorative; it is a visual representation of the protocol's architecture and the ethos of a modern, federated internet.

### The Hero Pose: Triumph over the Dangers of the Sea
The Captain’s triumphant stance represents the protocol's ability to successfully navigate the "dangerous seas" of the modern web — characterized by link rot, centralized gatekeeping, and data volatility. It signifies the safe traversal of precious cargo (archived data) through a "dangerous" network.

### A New Era of Leadership: The Woman of Neusnet
Choosing a woman as the figurehead represents a departure from the old guard of the internet. She symbolizes a new era of leadership and a new protocol designed for a decentralized, inclusive, and modern internet landscape. This aligns with the project's guiding slogan: *"The world is hers, but she can share it with you."*

### The Royal Navy Captain: A Symbol of Authority
The choice of a Royal Navy Captain is a deliberate nod to authority and trust. In the Neusnet protocol, this represents the trusted domains that serve as the anchor for identity and content distribution. It reflects a disciplined, orderly approach to data stewardship.

### The Ship: Neusnet as the Vessel
The ship represents Neusnet itself—the technological vessel that carries information across the federation. It is the infrastructure designed to ensure that data remains afloat and accessible, regardless of the turbulent conditions of individual server nodes.

### The Woman: The Spirit and Philosophy
The figure is the living spirit of the protocol. She embodies the philosophy that information is a resource meant to be shared. Her presence ensures that the technical layers of the protocol (the "Ship") remain dedicated to the human goal of free and resilient information exchange.

---

**Neusnet: the preservation of knowledge is everyone's responsibility.**