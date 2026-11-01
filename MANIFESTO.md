# The Neusnet Manifesto

## The Internet Was Meant to Be Shared

The internet began as a decentralized network where every computer could be both client and server. Universities, researchers, and communities exchanged information directly, peer-to-peer. No gatekeepers. No platforms. No permission required.

Somewhere along the way, that vision was lost.

Today, sharing files with the world involves limited options:
- **Subscription to cloud providers**: Monthly fees that scale with distribution volume.
- **Dependency on platforms**: Sovereignty is surrendered to third parties with the power to delete content, ban accounts, or alter terms unilaterally.
- **Accept centralization** where a handful of companies control what billions of people can see and share

**Neusnet exists to restore the original promise of the internet.**

---

## What Is Neusnet?

Neusnet is a **domain-anchored, Edge-to-Edge federated content distribution protocol** built on technologies that already work: DNS, HTTP, and cryptographic signatures.

It's designed to answer one simple question:

> **"What if your domain name could become a distributed filesystem that anyone can access, and authorized partner edges can help host?"**

### A New Usenet

Neusnet is a modern reimagining of the Usenet philosophy: content that flows between nodes, resides on local disks, and belongs to the community rather than a central platform. It aims to distribute content as freely as news once spread, with the resilience of the classic distributed web. (The name and the logo: [BRAND.md](./BRAND.md).)

### In Practice

- A domain owner manages a specific namespace (e.g., `example.com`).
- A DNS record and a signed manifest file are published.
- Suddenly, `neus://example.com/` becomes a browseable filesystem.
- Institutions and partners subscribe to the published content.
- Authorized servers become **Edge Mirrors**, providing public distribution.
- Individual LAN nodes can mirror from these Edges for local speed and archiving, though they remain invisible to the global network.
- Popular content becomes **faster and more resilient** through collaborative hosting.

**No blockchain. No tokens. No corporate control. Just the web, working the way it should have from the beginning.**

### The Low Barrier to Entry

Unlike many decentralized protocols that require specialized software or dedicated "nodes" just to view content, Neusnet is built to be **Web-Native**:

- **Zero-Install Browsing**: Anyone with a standard web browser like Chrome or Firefox can visit a Neusnet domain, browse the file list, and download content immediately via standard HTTP.
- **The "Prosumer" Path**: Users start as casual readers. Only when they want to proactively preserve content, ensure offline access, or support the community do they "upgrade" to the CLI to mirror the domain.
- **Selective Consumption**: Mirroring an entire 100GB archive is not required to access a single 10MB file. Participants remain consumers until they choose to become co-operators.

---

## Problem Analysis

### For Content Creators
- Hosting costs scale with popularity (success creates financial burden).
- Platforms exercise control to demonetize, shadowban, or remove work.
- Migration between services results in audience loss.
- Content owners lack a sovereign distribution channel.

### For Content Consumers
- Content disappears when servers go offline
- Popular downloads are slow (everyone hits the same server)
- No offline access without manual downloads
- Privacy concerns (platform tracking of viewer metrics).

### For Communities
- Archiving requires expensive infrastructure
- Preservation depends on a few dedicated individuals
- Takedowns can erase history
- Centralized platforms die (and take content with them)

**Neusnet solves these problems by making distribution collaborative, not centralized.**

---

## Core Principles

### 1. **Identity Through DNS**
A domain serves as a permanent identity. No anonymous hashes or complex wallet addresses are required. Resources are identified via `neus://domain.com` — human-readable, verifiable, and sovereign.

### 2. **Ownership Through Cryptography**
Every manifest is signed with a private key. Every client verifies the signature against the domain's DNS record. Impersonation and tampering are cryptographically prevented.

### 3. **Distribution Through Cooperation**
Distribution is cooperative and hierarchical. While anyone can mirror content to a local node for personal use, professional Edge servers (with public visibility) act as the backbone for global distribution. This ensures that while LAN nodes can "pull" from the grid, the network remains stable and discoverable via authorized "push" endpoints.

### 4. **Privacy Through Choice**
Participants determine the extent of mirroring and sharing. Hardware never hosts content without explicit individual consent, preventing accidental hosting and legal ambiguity.

### 5. **Resilience Through Decentralization**
Origins can go offline. Mirrors keep content alive. The network routes around damage. Information wants to be accessible, not trapped.

---

## What Neusnet Is NOT

### ❌ Not a Cryptocurrency
No mining. No tokens. No ICO. No "web3" buzzwords. Just practical infrastructure.

### ❌ Not a Startup
This is open source infrastructure, not a product seeking Series A funding. Like HTTP itself, Neusnet is a **protocol** that everyone can use and nobody owns.

### ❌ Not a Replacement for Everything
Neusnet focuses on solving one specific problem: **sustainable, distributed content sharing**. While websites, web apps, and interactive services serve their designated purposes, Neusnet addresses challenges where standard HTTP is less efficient: **large files, archival content, and community distribution**.

### ❌ Not Anonymous
IPFS provides anonymous but unaccountable hashes. Neusnet provides `neus://domain.com` — an accountable but autonomous identity. Domain owners remain reachable for legal or administrative notices, ensuring decentralization with accountability rather than anonymity with chaos.

---

## Use Cases

### 🎓 Academic Research
Universities publish datasets at `data.university.edu`. Other institutions mirror them. Researchers worldwide download from the nearest peer. Knowledge flows freely without cloud bills.

### 🎵 Independent Artists
Musicians release albums at `artist.com/music/`. Fans subscribe and auto-mirror. The artist's home server barely sweats while serving thousands. No Spotify taking 70%. No platform deciding what's "advertiser-friendly."

### 📚 Digital Archives
Community archives publish at `archive.org` (already possible!). Volunteers mirror collections they care about. Content survives even if Archive.org faces legal pressure or technical failure.

### 💾 Open Source Software
Developers publish releases at `project.org/releases/`. Contributors mirror binaries. Downloads get faster as projects become popular. No GitHub bandwidth limits. No CDN costs.

### 🗂️ Personal Publishing
Independent creators (authors, photographers, researchers) publish directly via any owned domain. This removes dependency on algorithms or institutional paywalls. Content is governed by the domain's own rules and sovereign identity.

---

## How It Works (Simply)

### For Publishers:
1. Install the Neusnet daemon
2. Add a DNS TXT record: `_neusnet.yourdomain.com`
3. Identify content in the local filesystem storage root (`~/neus/`).
4. Execute `neus publish <folder>` to generate a signed Merkle-DAG manifest.
5. Content is now discoverable via the federation.

### For Subscribers (Edge Nodes):
1. Install the Neusnet client
2. Mirror the domain: `neus mirror domain.com`
3. The node automatically reconciles missing blobs into its local pool.
4. Build the virtual view: `neus vfs --mirror domain.com`
5. The node is now an active Edge Mirror in the distribution grid.

### For Everyone:
- Popular content gets faster (more mirrors)
- Obscure content stays accessible (origin fallback)
- The domain remains the primary identity.
- The network grows organically

---

## The Technical Foundation

Neusnet doesn't reinvent the wheel. It combines battle-tested technologies:

- **DNS (RFC 1035, 1987)** — 40 years of proven identity infrastructure
- **HTTP/HTTPS (RFC 2616, 1999)** — Universal, cached, understood by every device
- **Ed25519 Signatures (2011)** — Fast, secure, standard cryptography
- **Content-Addressable Storage** — Sharded, global deduplication at the edge
- **Merkle Trees (1979)** — Efficient verification of large datasets

**If these technologies can run the internet, they can run Neusnet.**

---

## Why Now?

Several trends make this possible today that weren't feasible 10 years ago:

### 1. **Home Internet Is Fast**
Modern high-speed home connections (Fiber/5G) provide significant upload bandwidth, enabling any household to function as a high-fidelity CDN node.

### 2. **Hardware Is Cheap**
Raspberry Pi, old laptops, NAS devices — everyone has spare hardware that can run 24/7.

### 3. **Platform Fatigue Is Real**
Twitter chaos. Reddit API lockdown. YouTube demonetization. People want alternatives.

### 4. **Self-Hosting Culture Is Mainstream**
The r/selfhosted community has 500,000+ members. People are already running servers at home.

### 5. **Trust in Platforms Is Collapsing**
Content disappears. Accounts get banned. Terms change. People want ownership.

### 6. **The Return of the End-to-End Internet**
IPv6 is restoring the original "flat" architecture of the internet by eliminating the technical limitations of NAT. See the **[Future Outlook](./docs/future/ipv6-and-nat-death.md)** for how this enables every machine to become a first-class edge server.

**The conditions are right. The technology is ready. Someone just needs to build it.**

---

## Roadmap

### Phase 1: The Core (COMPLETE)
- Deterministic sharded pool storage.
- Ed25519 signing and DNS verification.
- Virtual Filesystem (VFS) Bridge.

### Phase 2: Edge Federation (CURRENT)
- Edge-to-Edge recursive mirroring.
- Zero-copy mirrored views.
- Subscription ledger for node intent.
- Garbage Collection (GC) for orphaned blobs (`neus gc`).

### Phase 3: Polish & Scale (Q4 2026)
- Gateway lazy loading (50k+ file support).
- Background sync & automated polling.
- Selective syncing by bucket/folder.

### Phase 4: Privacy & Mesh (2027+)
- Client-side AES-256 encryption.
- Blind Mirroring (hosting ciphertext).
- Global Edge Relays.

**Harvest Now, Decrypt Later.** Encryption will not make a mirror forget. Once a mirror node holds an encrypted blob it keeps it indefinitely, and data that is uncrackable today might become vulnerable to future compute. Neusnet is best used for content that *should* be preserved by the world; independence means actively stewarding your data and its risks.

---

## Get Involved

Neusnet is **open source** from day one. This isn't a startup pitch; it's a call to collaborate.

### Required Roles:
- **Developers** — Help build the reference implementation
- **Sysadmins** — Run early relay nodes
- **Writers** — Document use cases and tutorials
- **Users** — Test, provide feedback, and spread the word
- **Domain Owners** — Be among the first publishers

### Out of Scope:
- Venture capital
- Corporate partnerships
- Permission from platforms
- A "go-to-market strategy"

**Neusnet relies on participants who view the internet as shared infrastructure rather than corporate property.**

---

## The Vision

Imagine a web where:
- Artists distribute directly to fans
- Researchers share data without institutional budgets
- Archives preserve culture collaboratively
- Communities own their platforms
- Success doesn't require money — just content people want

**That's not utopian. It's just peer-to-peer distribution with good UX.**

Neusnet doesn't require everyone to switch all at once. It works alongside the existing web. A domain can be both `https://` and `neus://` simultaneously. Adoption can be gradual. Value is immediate.

---

## A Final Thought

The internet's original architects designed it to route around damage. To be resilient. To be shared.

The goal is not to dismantle existing structures, but to restore the original intent of a decentralized network.

**Neusnet is the internet working the way it should have all along: collaborative, resilient, and owned by everyone who uses it.**

---

## Collaboration

- **Repository:** [github.com/neusnet/neusnet](https://github.com/neusnet/neusnet)
- **Contributing:** [CONTRIBUTING.md](./CONTRIBUTING.md)
- **Specification:** [Technical Specification](./docs/architecture/technical-spec.md)

**The future of the internet is defined not by platforms, but by independent participants.**

**Standardization and resilient distribution are achieved through community collaboration.**

**Neusnet: the preservation of knowledge is everyone's responsibility.**

---

*Neusnet: The Autonomous Content Protocol*
*Version 1.0 Manifesto — February 2026*
