# The Neusnet Manifesto

## The Internet Was Meant to Be Shared

The internet began as a decentralized network where every computer could be both client and server. Universities, researchers, and communities exchanged information directly, peer-to-peer. No gatekeepers. No platforms. No permission required.

Somewhere along the way, that vision was lost.

Today, if you want to share files with the world, your options are:
- **Pay cloud providers** monthly fees that scale with your success
- **Surrender to platforms** that can delete your content, ban your account, or change their terms overnight
- **Accept centralization** where a handful of companies control what billions of people can see and share

**Neusnet exists to restore the original promise of the internet.**

---

## What Is Neusnet?

Neusnet is a **domain-anchored, peer-to-peer content distribution protocol** built on technologies that already work: DNS, HTTP, and cryptographic signatures.

It's designed to answer one simple question:

> **"What if your domain name could become a distributed filesystem that anyone can access, and everyone can help host?"**

### Why "Neus"?

The protocol scheme `neus://` carries a layered meaning:

- **German "neu"** means "new" — this is the new way the internet should work.
- **English "news"** — the sound evokes information sharing and spreading knowledge.
- **The "New Usenet"** — when pronounced, the name creates a bridge to **Usenet**, the original decentralized content network.

Neusnet is a modern reimagining of the Usenet philosophy: content that flows between nodes, resides on local disks, and belongs to the community rather than a central platform. It is 4 characters short, memorable, and focuses on the mission: distributing content as freely as news once spread, with the resilience of the classic distributed web.

### In Practice

- You own `example.com`
- You add one DNS record and one manifest file
- Suddenly, `neus://example.com/` becomes a browseable filesystem
- People subscribe to your content
- Their computers automatically become mirrors
- Popular content becomes **faster and more resilient** as more people access it

**No blockchain. No tokens. No corporate control. Just the web, working the way it should have from the beginning.**

### The Low Barrier to Entry

Unlike many decentralized protocols that require specialized software or dedicated "nodes" just to view content, Neusnet is built to be **Web-Native**:

- **Zero-Install Browsing**: Anyone with a standard web browser like Chrome or Firefox can visit a Neusnet domain, browse the file list, and download content immediately via standard HTTP.
- **The "Prosumer" Path**: Users start as casual readers. Only when they want to proactively preserve content, ensure offline access, or support the community do they "upgrade" to the CLI to mirror the domain.
- **Selective Consumption**: You don't have to mirror a whole 100GB archive to enjoy a single 10MB file. You remain a consumer until you choose to become a co-operator.

---

## Problem Analysis

### For Content Creators
- Hosting costs scale with popularity (success punishes you)
- Platforms can demonetize, shadowban, or delete your work
- Moving between services means losing your audience
- You don't own your distribution channel

### For Content Consumers
- Content disappears when servers go offline
- Popular downloads are slow (everyone hits the same server)
- No offline access without manual downloads
- Privacy concerns (platforms track everything you view)

### For Communities
- Archiving requires expensive infrastructure
- Preservation depends on a few dedicated individuals
- Takedowns can erase history
- Centralized platforms die (and take content with them)

**Neusnet solves these problems by making distribution collaborative, not centralized.**

---

## Core Principles

### 1. **Identity Through DNS**
Your domain is your identity. No anonymous hashes. No wallet addresses. Just `neus://yourname.com` — human-readable, verifiable, and yours.

### 2. **Ownership Through Cryptography**
Every manifest is signed with your private key. Every client verifies the signature against your DNS record. Nobody can impersonate you. Nobody can tamper with your content.

### 3. **Distribution Through Cooperation**
When you subscribe to content, you automatically help distribute it. Popular content becomes a swarm. Obscure content remains accessible from the origin. It just works.

### 4. **Privacy Through Choice**
You choose what to mirror. You choose what to share. Your computer never hosts content you don't consent to. No "accidental" hosting. No legal gray areas.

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
IPFS gives you `QmXa8f...` — anonymous but unaccountable. Neusnet gives you `neus://domain.com` — accountable but autonomous. Domain owners can be contacted, served legal notices, and held responsible. This is **decentralization with accountability**, not anonymity with chaos.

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
Bloggers, photographers, documentarians — anyone with a domain can publish directly. No Medium paywall. No Instagram algorithm. Just your content, your rules, your domain.

---

## How It Works (Simply)

### For Publishers:
1. Install the Neusnet daemon
2. Add a DNS TXT record: `_neusnet.yourdomain.com`
3. Drop files in `~/my-content/yourdomain.com/`
4. The daemon generates a signed manifest
5. You're now publishing to the distributed web

### For Subscribers:
1. Install the Neusnet client
2. Subscribe: `neus follow neus://domain.com`
3. Choose what to mirror (all, some folders, or on-demand only)
4. Content appears in your filesystem
5. You're now part of the distribution network

### For Everyone:
- Popular content gets faster (more mirrors)
- Obscure content stays accessible (origin fallback)
- Your domain remains your identity
- The network grows organically

---

## The Technical Foundation

Neusnet doesn't reinvent the wheel. It combines battle-tested technologies:

- **DNS (RFC 1035, 1987)** — 40 years of proven identity infrastructure
- **HTTP/HTTPS (RFC 2616, 1999)** — Universal, cached, understood by every device
- **Ed25519 Signatures (2011)** — Fast, secure, standard cryptography
- **Content Addressing (BitTorrent, 2001)** — Proven at internet scale
- **Merkle Trees (1979)** — Efficient verification of large datasets

**If these technologies can run the internet, they can run Neusnet.**

---

## Comparison to Existing Solutions

| | **Neusnet** | **IPFS** | **BitTorrent** | **Cloud Storage** |
|---|---|---|---|---|
| **Identity** | Human-readable domains | Anonymous hashes | Anonymous hashes | Corporate accounts |
| **Discovery** | DNS lookup | DHT or gateways | Tracker/magnet links | Search/recommendations |
| **Updates** | Automatic (manifest polling) | Manual pinning | New torrent file | Automatic |
| **Verification** | DNS + signatures | Content hashing | Info hash | Trust the provider |
| **Censorship Resistance** | Domain-level (you own DNS) | High (anonymous) | High (anonymous) | Low (provider controls) |
| **Barrier to Entry** | Own a domain | Install IPFS node | Find torrent file | Credit card |
| **Legal Accountability** | Clear (domain owner) | Unclear (anonymous) | Unclear (anonymous) | Clear (provider) |

---

## Why Now?

Several trends make this possible today that weren't feasible 10 years ago:

### 1. **Home Internet Is Fast**
Fiber and 5G home internet give households 100+ Mbps upload. Your home connection can be a CDN.

### 2. **Hardware Is Cheap**
Raspberry Pi, old laptops, NAS devices — everyone has spare hardware that can run 24/7.

### 3. **Platform Fatigue Is Real**
Twitter chaos. Reddit API lockdown. YouTube demonetization. People want alternatives.

### 4. **Self-Hosting Culture Is Mainstream**
The r/selfhosted community has 500,000+ members. People are already running servers at home.

### 5. **Trust in Platforms Is Collapsing**
Content disappears. Accounts get banned. Terms change. People want ownership.

**The conditions are right. The technology is ready. Someone just needs to build it.**

---

## Roadmap

### Phase 1: Proof of Concept (Q2 2026)
- Basic daemon (file watching, manifest generation)
- DNS verification
- HTTP serving with content addressing
- Simple CLI (`neus publish`, `neus follow`)

### Phase 2: Network Effects (Q3 2026)
- Peer discovery (mDNS for LAN, relay for WAN)
- Selective mirroring
- Basic web dashboard

### Phase 3: Polish & Scale (Q4 2026)
- WebSocket updates
- Chunk optimization
- Comprehensive documentation
- First major adopters (target: academic institutions)

### Phase 4: Ecosystem (2027+)
- Browser extensions
- Mobile clients
- Integration with existing tools (rsync, git-lfs)
- Private/encrypted buckets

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

- **Repository:** [Coming Soon - Q2 2026]
- **Discussion:** [Coming Soon]
- **Specification:** [See Technical Documentation]

**The future of the internet is defined not by platforms, but by independent participants.**

**Standardization and resilient distribution are achieved through community collaboration.**

---

*Neusnet: The Autonomous Content Protocol*
*Version 1.0 Manifesto — February 2026*
