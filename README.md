# Neusnet

**The Sovereign Content Protocol**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Status: In Development](https://img.shields.io/badge/Status-In%20Development-orange.svg)]()
[![Version: 1.0.0-alpha](https://img.shields.io/badge/Version-1.0.0--alpha-blue.svg)]()

> *Pronounced "neus" (like "news") — because information should be shared, not gatekept.*

---

## What Is Neusnet?

Neusnet is a **domain-anchored, peer-to-peer content distribution protocol** that makes your domain name a distributed filesystem.

It combines the **trust of DNS**, the **resilience of BitTorrent**, and the **simplicity of HTTP** into a protocol where:
- Your domain is your identity (`neus://yourdomain.com`)
- Popular content becomes faster (automatic CDN effect)
- You choose what to mirror (prosumer model)
- Everything is verified cryptographically

**No blockchain. No tokens. No corporate control. Just the web, working right.**

---

## Why "Neus"?

The name carries a multilingual pun:

- **German "neu"** = "new" — This is the new way the internet should work
- **English "news"** — Information spreading freely, peer to peer

It's pronounced like "news" in English, making it instantly memorable while nodding to its inspiration: rebuilding the web with the collaborative spirit of the original internet.

The protocol scheme `neus://` is short, meaningful, and works universally — no matter what language you speak.

---

## The Problem

**For Content Creators:**
- Hosting costs scale with popularity (success punishes you)
- Platforms can delete your content or ban your account
- You don't own your distribution channel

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

Neusnet turns content distribution into a **collaborative mesh**:

1. **Domain Owner** publishes files at `neus://example.com`
2. **Subscribers** choose what to mirror (all, some, or on-demand)
3. **The Network** automatically routes downloads to the nearest peer
4. **Popular content** becomes faster and more resilient as more people access it

```
Traditional Web:          Neusnet:

    [Origin]                [Origin]
       ↓                       ↓
    Everyone              [Subscriber 1] ←→ [Subscriber 2]
    downloads                  ↓                ↓
    from here            [Subscriber 3] ←→ [Subscriber 4]

(Slow, fragile)          (Fast, resilient)
```

---

## Quick Start

### Prerequisites

- **Bun** (Node.js/npm compatible runtime)
- A domain name (for publishing)
- Basic command line knowledge

### Installation

```bash
# Install the Neusnet daemon and CLI
bun install -g neusnet

# Verify installation
neusnet --version
```

### Publishing Content

```bash
# 1. Generate a keypair for your domain
neusnet keygen example.com

# 2. Add DNS TXT record (shown in output above)
# _neusnet.example.com. IN TXT "v=neus1 pk=ed25519:ABC123..."

# 3. Initialize your publishing directory
neusnet init ~/my-content

# 4. Add files to publish
cp my-files/* ~/my-content/example.com/

# 5. Publish (generates manifest and starts daemon)
neusnet publish example.com

# Your content is now available at:
# neus://example.com/
```

### Subscribing to Content

```bash
# Follow a domain
neusnet follow neus://example.com

# Choose what to mirror
neusnet mirror neus://example.com/datasets --mode=full
neusnet mirror neus://example.com/videos --mode=lazy

# View your subscriptions
neusnet list

# Content appears in:
~/neus/virtual/example.com/
```

### Checking Status

```bash
# Show daemon status
neusnet status

# Show pool statistics
neusnet pool stats

# Show active subscriptions
neusnet subscriptions

# Show bandwidth usage
neusnet bandwidth
```

---

## How It Works

### 1. Identity Through DNS

Domains prove ownership by publishing a public key in DNS:

```
_neusnet.example.com. IN TXT "v=neus1 pk=ed25519:PUBLIC_KEY"
```

### 2. Content Addressing

Files are stored by their SHA-256 hash, ensuring:
- Immutability (can't be changed without detection)
- Deduplication (same file = same hash)
- Integrity (corruption is immediately visible)

### 3. Signed Manifests

Domain owners publish a signed manifest at:
```
https://example.com/.well-known/neusnet.manifest.json
```

Clients verify:
- DNS public key matches manifest signature
- Manifest signature is valid (Ed25519)
- HTTPS certificate matches domain

### 4. Peer Discovery

When you mirror content:
- You announce to the domain's relay
- New downloaders get a list of peers
- Connections try: LAN peers → WAN peers → Origin

### 5. Selective Mirroring

Choose how to interact with each bucket:

- **IGNORE** - Don't show these files
- **LAZY** - Show as placeholders, download on-demand
- **MIRROR** - Proactively sync and seed to others

### 6. Infrastructure & Global Standards

#### The "De Facto" Protocol Port: 22123
The choice of `22123` is a deliberate act of **Independent Infrastructure Design**:
- **Non-Colliding**: Outside the standard ranges for databases, web servers, and development tools (8080, 5432, 6379).
- **Institutional Signal**: Located in the IANA Registered Port range, signaling a dedicated network service.
- **Independent Strategy**: Establishing port `22123` through "implementation first" to avoid early-stage registration hurdles.

See the full **[Port Allocation & Transport Philosophy](.dev/features/PORT_STRATEGY.md)** for more technical details.

---

## Architecture Overview

The protocol separates **Global Settings** (identity, private keys) from **Local Data** (blobs, caches).

- **Settings**: `~/.neus/` (Global configuration and signing keys)
- **Data (The Pool)**: `~/neus/` (The default storage root)

```
~/neus/
├── pool/              # Content-addressed storage
│   └── sha256/        # Files stored by hash
├── manifests/         # Cached domain manifests
├── subscriptions/     # Your subscription config
└── virtual/           # Symlinked user-facing filesystem
    └── domain.com/    # Human-readable structure
        └── file.txt → ../../pool/sha256/abc123...
```

**Key Insight:** Files in `virtual/` are just symlinks to hashes in `pool/`. The same file can appear in multiple places while only using disk space once.

---

## Use Cases

### 🎓 Academic Research
Universities publish datasets. Other institutions mirror them. Researchers download from the nearest peer. Knowledge flows freely without cloud bills.

### 🎵 Independent Artists
Musicians release albums at `artist.com/music/`. Fans subscribe and auto-mirror. The artist's home server barely sweats while serving thousands.

### 📚 Digital Archives
Community archives publish collections. Volunteers mirror what they care about. Content survives even if the original archive faces pressure.

### 💾 Open Source Software
Developers publish releases. Contributors mirror binaries. Downloads get faster as projects become popular. No GitHub bandwidth limits.

### 🗂️ Personal Publishing
Anyone with a domain can publish. No Medium paywall. No Instagram algorithm. Just your content, your rules, your domain.

---

## Project Status

**Current Phase:** Development (v1.0.0-alpha)

**Working:**
- ✅ Content-addressed pool storage
- ✅ Manifest generation and signing
- ✅ DNS verification
- ✅ Basic HTTP serving

**In Progress:**
- 🚧 CLI tools (`publish`, `follow`, `mirror`)
- 🚧 Peer discovery (relay-based)
- 🚧 Selective mirroring
- 🚧 Manifest polling for updates

**Planned:**
- 📋 mDNS for LAN discovery
- 📋 WebSocket for live updates
- 📋 Web dashboard
- 📋 NAT traversal (STUN/TURN)

See [ROADMAP.md](./ROADMAP.md) for detailed timeline.

---

## Documentation

- **[Manifesto](./MANIFESTO.md)** - The vision and philosophy
- **[Technical Specification](./project/TECHNICAL_SPEC.md)** - Architecture and protocol details
- **[API Reference](./docs/API.md)** - HTTP and CLI interfaces *(coming soon)*
- **[Deployment Guide](./docs/DEPLOYMENT.md)** - Running in production *(coming soon)*
- **[Contributing](./CONTRIBUTING.md)** - How to get involved *(coming soon)*

---

## Technology Stack

**Core:**
- **Runtime**: Bun (instead of Node.js for performance)
- **Language**: TypeScript
- **Cryptography**: Ed25519 signatures
- **Addressing**: SHA-256 content hashing
- **Identity**: DNS TXT records
- **Transport**: HTTP/HTTPS (via `Bun.serve`)

**Dependencies:**
- `@noble/ed25519` - Signing and verification
- `bun:sqlite` - Local state storage (native)
- `mdns` - Local network discovery


---

## Security

### What Neusnet Protects Against

- ✅ **Content Tampering** - Cryptographic hashes verify integrity
- ✅ **Impersonation** - DNS + signatures prove identity
- ✅ **MITM Attacks** - HTTPS secures manifest delivery

### What Neusnet Does NOT Protect Against

- ❌ **Domain Hijacking** - Use DNSSEC and monitor your DNS
- ❌ **Compromised Keys** - Protect your private key (hardware keys recommended)
- ❌ **Relay DoS** - Use multiple relays, fallback to origin

See [SECURITY.md](./SECURITY.md) for threat model and best practices.

## 🔐 Autonomous Privacy & The "HNDL" Warning

Neusnet empowers you to distribute content without middlemen, but it also carries the unique responsibilities of a Peer-to-Peer system.

### ⚠️ The "Harvest Now, Decrypt Later" Reality
If you publish **Encrypted Buckets**, remember:
- **Ciphertext is Permanent**: Once a mirror node has your encrypted blobs, they have them forever. Even if you "unpublish" them, you cannot force a peer to delete their local copy.
- **The Quantum Threat**: Data that is uncrackable today might become vulnerable to future supercomputers or Quantum attacks.

### 🛡️ Local-First Best Practices
1. **Public by Default**: Use Neusnet primarily for public content that *should* be preserved by the world.
2. **Selective Mirroring**: Share sensitive encrypted buckets *only* with trusted peers (friends/family) rather than the public mesh.
3. **Identity is Permanent**: Your domain name is irreversibly linked to your manifest. Ensure your private key is protected via hardware security.

**Independence means you are the master of your data—and the captain of its risks.**

---

## Comparison to Alternatives

| Feature | Neusnet | IPFS | BitTorrent | Cloud Storage |
|---------|---------|------|------------|---------------|
| **Identity** | Human domains | Hashes | Hashes | Corporate accounts |
| **Discovery** | DNS lookup | DHT/gateways | Tracker | Search/recommendations |
| **Updates** | Automatic | Manual pinning | New torrent | Automatic |
| **Trust Model** | Domain ownership | Content hash | Info hash | Trust provider |
| **Barrier to Entry** | Own a domain | Install node | Find torrent | Credit card |
| **Legal Accountability** | Clear (domain owner) | Unclear | Unclear | Clear (provider) |

---

## FAQ

### Q: Do I need to port forward?
**A:** Not for Phase 1. The origin acts as a relay. Direct P2P (Phase 2+) benefits from port forwarding but isn't required.

### Q: What if my ISP blocks incoming connections?
**A:** You can still download. For publishing, the relay handles incoming requests. For seeding, you'll rely on relay fallback.

### Q: Can I use this for private file sharing?
**A:** Phase 1 is public-only. Encrypted buckets are planned for Phase 3+.

### Q: How is this different from Syncthing?
**A:** Syncthing is for personal sync between your devices. Neusnet is for public distribution to anyone who subscribes.

### Q: What about illegal content?
**A:** Domain owners are accountable (you can contact/sue them). Users choose what to mirror (no accidental hosting). Standard laws apply.

### Q: Why not use IPFS?
**A:** IPFS uses anonymous hashes (`QmXa8f...`). Neusnet uses domains (`neus://example.com`). It's about identity and accountability.

### Q: Can browsers access `neus://` URLs?
**A:** Not yet. Phase 1 requires a client. Future: browser extension to intercept `neus://` URLs or redirect to `https://` gateway.

---

## Getting Involved

Neusnet is **open source** and community-driven. We welcome:

- **Developers** - Help build the reference implementation
- **Technical Writers** - Improve documentation
- **Testers** - Try early releases and report bugs
- **Domain Owners** - Be among the first publishers
- **Users** - Provide feedback on UX and features

### Ways to Contribute

1. **Star this repo** - Show interest and help visibility
2. **Join discussions** - Share ideas in GitHub Discussions
3. **Report bugs** - Use GitHub Issues
4. **Submit PRs** - Code contributions welcome
5. **Spread the word** - Tell others about the project

See [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines.

---

## Roadmap

### Phase 1: Proof of Concept (Q2 2026)
Core functionality: publish, subscribe, verify, download

### Phase 2: Network Effects (Q3 2026)
Peer discovery, selective mirroring, web dashboard

### Phase 3: Polish & Scale (Q4 2026)
NAT traversal, encryption, production-ready deployment

### Phase 4: Ecosystem (2027+)
Browser integration, mobile apps, widespread adoption

See [ROADMAP.md](./ROADMAP.md) for detailed milestones.

---

## Philosophy

The internet was designed to be decentralized. Somewhere along the way, we forgot.

Neusnet doesn't require burning everything down and starting over. It works alongside the existing web. A domain can be both `https://` and `neus://` simultaneously.

**We're not replacing the web. We're remembering what it was supposed to be:**
- Collaborative, not corporate
- Resilient, not fragile
- Owned by everyone, controlled by no one

---

## License

MIT License - See [LICENSE](./LICENSE) for details

---

## Contact

- **Website:** [neusnet.org](https://neusnet.org) *(coming soon)*
- **GitHub:** [github.com/username/neusnet](https://github.com/username/neusnet)
- **Discussions:** [GitHub Discussions](https://github.com/username/neusnet/discussions)
- **Email:** hello@neusnet.org

---

## Acknowledgments

Inspired by:
- **HTTP/HTTPS** - The protocol that already works everywhere
- **DNS** - 40 years of reliable, federated identity
- **Usenet** - The original distributed discussion system
- **BitTorrent** - Proving P2P can scale to internet size
- **IPFS** - Pioneering content addressing

Built with gratitude for the shoulders of giants.

---

**Neusnet: Where neus spreads like news.**

*Version 1.0 - The internet, collaborative again.*
