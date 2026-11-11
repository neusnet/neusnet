# Neusnet Technical Specification v1.0

**Status:** Working Draft
**Date:** February 2026
**Protocol Scheme:** `neus://`

---

## Table of Contents

1. [Overview](#overview)
2. [Architecture](#architecture)
3. [Identity & Verification](#identity--verification)
4. [Content Addressing](#content-addressing)
5. [Manifest Schema](#manifest-schema)
6. [Peer Discovery](#peer-discovery)
7. [Data Transfer](#data-transfer)
8. [Selective Mirroring](#selective-mirroring)
9. [Security Model](#security-model)
10. [Implementation Phases](#implementation-phases)
11. [Attack Vectors & Mitigations](#attack-vectors--mitigations)
12. [Development Guidelines](#development-guidelines)

---

## Overview

### Design Goals

Neusnet is a domain-anchored, Content-Addressable Storage (CAS) distribution protocol, directly inspired by the `alt.binaries` evolution of Usenet. It is designed to:

1. **Leverage existing infrastructure** - Built on DNS, HTTP/HTTPS, and standard cryptography.
2. **Maintain human-readable identity** - Domain names as the root of trust (verifiable identity via DNS).
3. **Stateless Federation** - A hub-and-spoke network where public Edge Servers mirror each other.
4. **Ensure data integrity** - Content addressing with cryptographic verification (Merkle-DAG).
5. **Private Buckets (planned)** - Encrypted buckets stay unreadable to mirrors until unlocked by a key-holder.

### Core Innovations

- **DNS-Anchored Identity**: Uses existing DNS `TXT` records for public key verification.
- **Content-Addressable Storage (CAS)**: Deduplicated storage using SHA-256 sharding.
- **Federated Edge-to-Edge**: Mirroring between public servers over plain HTTP, instead of peer-to-peer tunnels.
- **HTTP-as-Carrier**: Uses standard, stateless HTTP GET requests over Port `22123` for all transport.

---

## Architecture

### Three-Layer Model

```
┌─────────────────────────────────────────┐
│  Application Layer (User Interface)     │
│  - CLI tools                            │
│  - Web dashboard                        │
│  - File browser integration             │
└─────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────┐
│  Protocol Layer (Neusnet Daemon)        │
│  - DNS verification                     │
│  - Manifest parsing                     │
│  - Federated mirroring                  │
│  - Content routing                      │
└─────────────────────────────────────────┘
                    ↓
┌─────────────────────────────────────────┐
│  Storage Layer (Content Pool)           │
│  - Content-addressed storage            │
│  - Symlink virtual filesystem           │
│  - Merkle tree verification             │
└─────────────────────────────────────────┘
```

### Three Network Roles

1. **The Admin (Publisher)**: Publishing is a local-first administrative operation. Admins move files to an Edge Server via secure channels (SSH/SCP) and run `neus publish` to generate the Merkle-DAG and sign the manifest.
2. **The Edge Server (Node)**: Publicly accessible machines (VPS/Dedicated) that expose port `22123`. They serve JSON manifests and binary blobs via stateless HTTP. Servers mirror other domains by validating DNS keys.
3. **The Client (Subscriber)**: NAT-bound end-users who pull data only. They use `neus pull neus://domain/bucket` to resolve the DAG and download blobs via outbound HTTP requests. No port-forwarding required.

Neusnet does no NAT traversal (no STUN/TURN). A node that serves must be reachable on its port: over IPv6, on a public IPv4 address, or through a forwarded port. Pulling needs only outbound HTTP.

### Storage Model (CAS)

Neusnet is a **Content-Addressable Storage** system for heavy data distribution. It is **not** an NFS (Network File System):
- No real-time file locking.
- No application-layer messaging.
- No background bi-directional sync (Client to Server).
- Strictly focused on reliable, verified blob distribution.

### Filesystem Structure

The protocol separates **Global Settings** (identity, private keys) from **Local Data** (blobs, caches).

- **Settings**: `~/.neus/` (Global configuration and signing keys)
- **Data (The Pool)**: `~/neus/` (The default storage root)

```
~/neus/
├── pool/                    # Content-addressed storage
│   ├── sha256/
│   │   ├── ab/cd/ef...     # First 6 chars as directory path
│   │   └── 12/34/56...
│   └── merkle/             # Merkle tree metadata
├── manifests/              # Cached domain manifests
│   ├── domain.com.json
│   └── another.org.json
├── subscriptions/          # User's subscription list
│   └── config.json
└── virtual/                # Symlink filesystem (user-facing)
    ├── domain.com/
    │   ├── folder/
    │   │   └── file.txt -> ../../pool/sha256/ab/cd/ef...
    │   └── another/
    └── another.org/
```

---

## Identity & Verification

### Core Principle: DNS Is Identity and Verification, Never a Gate

1. **Identity and verification come from DNS.** A node's identity is its domain. The
   domain's `_neusnet.<domain>` TXT record holds the Ed25519 public key, and a manifest is
   authentic only if its signature verifies against that key.
2. **DNS is never a precondition to operate.** A node without a domain must still run,
   publish, serve and be mirrored. No part of the daemon may block or degrade because a
   node has no domain or its DNS can't be resolved.
3. **Without a domain there is no identity.** Content from a domain-less node is
   **unverified**. Peers can take it only by opting in explicitly: `--skip-verify`, or a
   key supplied out of band with `--key`. Clients must say loudly that it is unverified,
   and must never present it as coming from a domain.

**Names without DNS.** A node may publish under any name, with or without a DNS record:
`mycoolneusnetnode` is served at `/.well-known/neusnet/domains/mycoolneusnetnode/manifest.json`
like any domain. With no name set, the node falls back to `localhost`. Anyone can serve a
manifest under any name; only DNS verification gives the name meaning. A peer refuses such
a manifest by default: there is no TXT record, or a real domain's record holds another key.

**Limits of the `localhost` default.** Every node that keeps the default shares the name, so:
a peer that mirrors two of them keeps one, in `mirror/localhost/`; a later mirror may be
refused as a rollback if its manifest is older; and a `localhost` node that mirrors another
one serves its own manifest at that URL. Choosing a distinct name avoids this, though it
still proves nothing.

Names are stored and served in canonical form only (lowercase, Unicode as an A-label, no
trailing dot): `publish` canonicalizes the name it signs for and refuses one that could never
be served, such as `my_node`.

### The Neusnet Handshake

The verification flow ensures that content genuinely comes from the claimed domain owner.

#### Step 1: DNS Public Key Lookup

Domain owner publishes an Ed25519 public key in DNS:

```
_neusnet.domain.com.  IN  TXT  "v=neus1; k=8ef05a8f...41ad"
```

**Format:**
- `v=neus1` - Protocol version
- `k=HEX_PUBLIC_KEY` - Raw 32-byte Ed25519 public key, hex-encoded (64 chars)

Clients pick the record that starts with `v=neus1; k=`. `neus id` prints the exact value to publish.

#### Step 2: Fetch Manifest

Client fetches the signed manifest from the daemon port:

```
GET http://domain.com:22123/.well-known/neusnet/domains/domain.com/manifest.json
```

The same URL shape works on the origin and on any mirror; there is no separate route for a
node's own manifest. The `<domain>` segment is the canonical form only: the lowercase A-label
(punycode) with LDH syntax, one or more labels (a local node may use `localhost`) and no trailing dot. A node answers 404 for any other spelling of a
domain, as for a domain it does not carry, so each domain has exactly one URL.

#### Step 3: Signature Verification

The manifest contains:

```json
{
  "spec_version": "1.0",
  "domain": "domain.com",
  "signature": "HEX_ED25519_SIGNATURE",
  "content": { ... }
}
```

Verification logic:

```javascript
// Pseudocode
async function verifyDomain(domain) {
  // 1. Get public key from DNS
  const dnsRecord = await resolveTXT(`_neusnet.${domain}`);
  const publicKey = extractPublicKey(dnsRecord);

  // 2. Fetch manifest
  const response = await fetch(`http://${domain}:22123/.well-known/neusnet/domains/${domain}/manifest.json`);
  const manifest = await response.json();

  // 3. Verify signature
  const contentBytes = canonicalJSON(manifest.content);
  return ed25519.verify(
    publicKey,
    contentBytes,
    hexDecode(manifest.signature)
  );
}
```

#### Security Properties

- **DNS provides identity** - Only domain owner can modify DNS records
- **Ed25519 provides authenticity** - Only private key holder can sign manifests
- **Hashes provide integrity** - Transport is plain HTTP; a tampered manifest fails the
  signature check and a tampered blob fails its SHA-256 check before entering the pool
- **No central authority** - Verification is cryptographic, not trust-based

---

## Content Addressing

### SHA-256 Hashing

All content is addressed by its SHA-256 hash, ensuring:
- **Immutability** - Content cannot be altered without changing its address
- **Deduplication** - Identical content across domains shares storage
- **Integrity** - Corrupted data is immediately detectable

### File Storage in Pool

Files are stored using the first 6 characters of their hash as directory structure:

```bash
# File with hash: abcdef1234567890...
~/neus/pool/sha256/ab/cd/ef/abcdef1234567890...

# Benefits:
# - Avoids filesystem limits on files per directory
# - Maintains reasonable directory tree depth
# - Easy to locate files programmatically
```

### Virtual Filesystem with Symlinks

User-facing structure uses symlinks:

```bash
~/neus/virtual/domain.com/photos/vacation.jpg
    -> ../../../pool/sha256/ab/cd/ef/abcdef123...

# Properties:
# - User sees human-readable paths
# - Same file can appear in multiple locations
# - Only one copy stored in pool
# - Standard file browsers work transparently
```

### Atomic File Storage

Neusnet implements an **Atomic File (Full Copy)** storage model. Unlike systems that shard files into fixed-size chunks or calculate binary deltas, Neusnet stores every file as a complete, distinct blob in the Content Pool.

For a detailed explanation of the rationale, including security, resiliency, and archival benefits, see [Atomic File Storage](./atomic-file-storage.md).


**Key Properties:**
- **Deterministic GC**: Reference counting is simple and risk-free.
- **Sequential I/O**: High-speed reads optimized for modern hardware.
- **Human-Readable Recovery**: Data remains recoverable directly from disk in case of database loss.
- **WORM Optimized**: Perfect for archival workloads (Write Once, Read Many).




---

## Manifest Schema

### Structure (v1.0)

```json
{
  "spec_version": "1.0",
  "domain": "example.com",
  "signature": "HEX_SIGNATURE_OF_CONTENT_FIELD",
  "content": {
    "metadata": {
      "title": "example.com",
      "timestamp": 1770733800,
      "updated": "2026-02-10T14:30:00.000Z"
    },
    "buckets": [
      {
        "id": "datasets",
        "path": "datasets",
        "description": "Published via Neusnet CLI",
        "total_size": 53687091200,
        "file_count": 342,
        "index_hash": "sha256:abc123...",
        "updated": "2026-02-10T14:30:00.000Z"
      },
      {
        "id": "root",
        "path": "",
        "description": "Published via Neusnet CLI",
        "total_size": 15728640,
        "file_count": 23,
        "index_hash": "sha256:xyz789..."
      }
    ],
    "relays": []
  }
}
```

The manifest holds only bucket **pointers**. File listings live in content-addressed
`BucketIndex` blobs in the pool, one per directory, reached from `index_hash` and fetched
like any blob, at the location the node announces in `node.json` (see [Data Transfer](#data-transfer) and [Binary Indices](../protocol/binary-indices.md)).

### Field Definitions

**Top Level:**
- `spec_version` - Protocol version (currently `"1.0"`)
- `domain` - The verified domain name
- `signature` - Ed25519 signature of the canonical `content` bytes (hex, 128 chars)
- `content` - The actual manifest data (signed)

**Metadata:**
- `title` - Human-readable name (the CLI sets it to the domain)
- `timestamp` - Unix time in seconds of the last publish
- `updated` - ISO 8601 timestamp of the last publish
- `description`, `maintainer` - Optional; not set by the CLI today

**Buckets** (sorted by `id`):
- `id` - Unique identifier within domain (`mirror` is reserved)
- `path` - Relative mount path, no leading `/`; `""` for the root mount
- `description` - Optional, human-readable purpose
- `total_size` - Total bytes in bucket
- `file_count` - Number of files
- `index_hash` - `sha256:<hex>` of the bucket's root `BucketIndex` blob
- `updated` - Optional; set when an existing bucket is republished

**Index entries** (inside `BucketIndex` blobs, sorted by `name`):
- `name` - File or directory name
- `type` - `file` or `directory`
- `hash` - `sha256:<hex>` of the file content, or of the child `BucketIndex` for directories
- `size` - Bytes (recursive for directories)
- `count` - 1 for files, recursive file count for directories
- `mime_type` - Optional, files only
- `modified` - ISO 8601 timestamp

**Relays:** reserved; the CLI always writes `[]`. Type: `{ url, location?, capabilities[] }`.

---

## Federated Discovery & Mirroring

Neusnet replaces brittle P2P swarming with a **Hub-and-Spoke Federation**.

### 1. Server-to-Server Handshake
When an Edge Server is configured to mirror another domain:
1. It resolves `_neusnet.target-domain.com` to get the public key.
2. It fetches the manifest from `http://target-domain.com:22123/.well-known/neusnet/domains/target-domain.com/manifest.json`.
3. It validates the signature and proceeds to download missing blobs.

### 2. Client Resolution
End-users never "announce" themselves to the network. They remain silent, NAT-bound consumers:
1. Client translates `neus://example.com/data` to `http://example.com:22123/...`.
2. It fetches the signed manifest.
3. It pulls blobs using standard HTTP GET range requests.

### 3. Identity Verification (The Neusnet Handshake)

Verification logic is strictly cryptographic:

1. **DNS Public Key Lookup**: `_neusnet.domain.com. IN TXT "v=neus1; k=<hex>"`
2. **Signature Check**: Validate that the manifest was signed by the private key holder associated with that DNS record.
3. **SSL/TLS Integrity**: When available, HTTPS is used for the manifest fetch to prevent MITM.

---

## Data Transfer

### Blob Location (node descriptor)

The protocol fixes no blob path: whoever controls an origin owns its paths (RFC 8820,
BCP 190). Each node publishes a small unsigned descriptor at the one well-known name:

```http
GET /.well-known/neusnet/node.json HTTP/1.1

{ "spec_version": "1.0", "domain": "example.com", "blobs": "/neus/sha256/{hash}" }
```

- `blobs` is required: a URI template (RFC 6570, one `{hash}`) that is either a path on
  the node or an absolute `http(s)` URL (a CDN, object storage). Clients read it and never
  assume a path; it resolves against the node's origin.
- `domain` is a hint, present only when the node publishes its own manifest (a pure mirror
  omits it). Manifests are verified against DNS, so it carries no trust.
- No signature: blobs verify by hash, so the announced location needs no trust. Each node
  announces its own, which is why a mirror can serve blobs from somewhere else than its origin.
- The reference implementation announces `/neus/sha256/{hash}` unless `NEUS_BLOBS_PATH` says otherwise.
- Clients cache the descriptor per origin for a few minutes and treat a missing or invalid one as a peer that cannot serve blobs.

### HTTP Range Requests

Blobs are served using standard HTTP with Range support (shown at the default location):

```http
GET /neus/sha256/abcdef123... HTTP/1.1
Host: example.com
Range: bytes=0-5242879

HTTP/1.1 206 Partial Content
Content-Range: bytes 0-5242879/52428800
Content-Length: 5242880
Content-Type: application/octet-stream

[5MB of data]
```

**Benefits:**
- Resume interrupted downloads
- Parallel chunk downloads
- Standard HTTP caching works (see below)
- CDNs and reverse proxies compatible

### Caching and CORS

Blobs are immutable by construction, so a node serves them with
`Cache-Control: public, max-age=31536000, immutable` and the hash as `ETag` (quoted).
A request with a matching `If-None-Match` gets `304 Not Modified`. Any proxy or CDN in
front of a node can cache blobs forever.

Manifests and `node.json` can change on republish: `Cache-Control: public, max-age=60`
plus an `ETag` of the exact body, with `304` on a match.

Every public route (manifests, blobs, `node.json`) sends `Access-Control-Allow-Origin: *`
and exposes `Content-Length`, `Content-Range`, `Accept-Ranges` and `ETag`; `OPTIONS` on
these routes answers a preflight for `Range` and `If-None-Match`. The content is public and
verified by hash and signature, so a plain web page can fetch and verify it in the browser
with no gateway involved.

### Stateless Download Strategy

Clients and Mirroring Servers pull data using a simple hierarchy:

1. **Local Check**: Check if the hash already exists in the local Content Pool.
2. **Federated Source**: Request the blob from the domain's Edge Server (Port 22123).
3. **Mirror Source (Optional)**: If the client knows of other Edge Servers mirroring the same domain, it can pull chunks from them.

```javascript
async function downloadFile(fileHash, domain) {
  // 1. Local check
  if (await existsInPool(fileHash)) {
    return getFromPool(fileHash);
  }

  // 2. Outbound HTTP pull from Edge Server
  return await downloadFromEdgeServer(domain, fileHash);
}
```

### Chunk Verification

For large files split into chunks:

```javascript
async function downloadFileWithChunks(merkleMetadata) {
  const chunks = merkleMetadata.chunks;
  const downloadedChunks = [];

  for (const chunkInfo of chunks) {
    const chunkData = await downloadChunk(chunkInfo.hash);

    // Verify chunk hash immediately
    const computedHash = sha256(chunkData);
    if (computedHash !== chunkInfo.hash) {
      throw new Error(`Chunk verification failed: ${chunkInfo.hash}`);
    }

    downloadedChunks.push(chunkData);
  }

  // Assemble file
  const completeFile = Buffer.concat(downloadedChunks);

  // Verify complete file hash
  const fileHash = sha256(completeFile);
  if (fileHash !== merkleMetadata.file_hash) {
    throw new Error("File verification failed");
  }

  return completeFile;
}
```

---

## Selective Mirroring

### Subscription Policies

Users configure how they interact with each domain:

```json
{
  "subscriptions": [
    {
      "domain": "example.com",
      "policy": "selective",
      "buckets": [
        {
          "id": "datasets",
          "mode": "mirror",
          "auto_update": true
        },
        {
          "id": "videos",
          "mode": "lazy",
          "auto_update": false
        },
        {
          "id": "archive",
          "mode": "ignore"
        }
      ],
      "relay_participation": true,
      "bandwidth_limit": "10Mbps"
    }
  ]
}
```

### Mirroring Modes

**IGNORE:**
- Bucket exists in manifest but is not visible locally
- No storage used
- User doesn't see files

**LAZY (On-Demand):**
- Files appear in virtual filesystem as 0-byte placeholders
- Content downloaded when user opens file
- Stored in pool after first access
- Useful for large archives where you might need some files

**MIRROR (Proactive Sync):**
- All files downloaded automatically
- Background sync checks for updates
- Becomes peer/seed for this bucket
- Useful for content you use frequently or want to help distribute

### Seeding Behavior

### Mirroring (Seeding) Behavior

When an Edge Server mirrors content, it automatically participates in distribution as a public spoke:

```javascript
// Edge Server refreshes its local manifest cache every 5 minutes
setInterval(async () => {
  const mirroredDomains = await getMirroredDomains();

  for (const domain of mirroredDomains) {
    await fetchLatestManifest(domain);
    await syncMissingBlobs(domain);
  }
}, 5 * 60 * 1000);
```

Server operators can configure:
- Upload bandwidth limit.
- Concurrent download/mirroring tasks.
- Storage quotas per federated domain.

---

## Security Model

### Trust Boundaries

```
┌─────────────────────────────────────────────────┐
│ TRUSTED: DNS + HTTPS                            │
│ - Domain ownership verified by DNS registrar    │
│ - Transport secured by TLS certificate          │
│ - Public key authenticity tied to domain        │
└─────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────┐
│ CRYPTOGRAPHICALLY VERIFIED: Manifest            │
│ - Ed25519 signature ensures authenticity        │
│ - Manifest tampering immediately detectable     │
│ - Content hashes provide integrity guarantee    │
└─────────────────────────────────────────────────┘
                        ↓
┌─────────────────────────────────────────────────┐
│ UNTRUSTED: Federated Edge Network               │
│ - Servers can lie about having content          │
│ - Servers can send corrupted data               │
│ - BUT: All data verified against signed hashes  │
│ - Corrupted chunks rejected immediately         │
└─────────────────────────────────────────────────┘
```

### Threat Model

**What Neusnet DOES protect against:**

1. **Content Tampering**
   - Peer sends corrupted chunk → Hash verification fails, chunk rejected
   - Attacker modifies file in pool → Symlink points to wrong hash, user detects

2. **Impersonation**
   - Attacker claims to be "example.com" → DNS lookup fails or signature invalid
   - Attacker compromises relay → Can't forge manifest signatures

3. **MITM Attacks**
   - Manifest fetch via HTTPS → TLS prevents interception
   - Peer connections can be opportunistically encrypted (Phase 2)

**What Neusnet DOES NOT protect against:**

1. **Domain Hijacking**
   - If attacker gains control of DNS, they can publish new manifests
   - Mitigation: Use DNSSEC, monitor domain for unauthorized changes

2. **Compromised Private Key**
   - If Ed25519 private key is stolen, attacker can sign malicious manifests
   - Mitigation: Key rotation mechanism (Phase 2), hardware key storage

3. **Relay/Server DoS**
   - An Edge Server can be overwhelmed, preventing content discovery.
   - Mitigation: Multiple mirroring servers (federation), fallback to origin.

4. **Traffic Analysis**
   - An attacker controlling multiple mirrors can track which IPs download which files.
   - Mitigation: Use HTTPS for all Edge traffic, Phase 3 Proxy/Onion options.

### Privacy Considerations

**What's visible:**
- To origin: Which IPs poll for manifest updates.
- To Edge Servers: Your IP and which blobs you are pulling.

**What's NOT visible:**
- Content of files (unless the bucket is public; otherwise it is ciphertext).
- Your complete subscription list (known only to your local client).
- Which files you've opened locally (until you pull them from a server).

**Future privacy enhancements (Phase 3+):**
- Proxy/Onion routing for client connections.
- Private information retrieval for manifest updates.

---

## Implementation Phases

### Phase 1: Proof of Concept (Q2 2026)

**Goal:** Demonstrate Federated CAS architecture (Hub-and-Spoke).

**Components:**
- **Local Publisher**: `neus publish` (Merkle-DAG + Ed25519 signing).
- **Edge Server**: `neus serve` on port 22123 (Stateless HTTP).
- **DNS Identity**: `TXT` record resolution for public key verification.
- **Federated Mirroring**: Server-to-server manifest polling and blob pull.
- **Subscriber CLI**: `neus pull` for NAT-bound clients.

**Technical Decisions:**
- **Transport**: Outbound HTTP/1.1 (stateless).
- **Mirroring**: Edge Servers act as primary sources; no reverse tunnels.
- **Chunk Size**: 5MB default for Merkle-DAG.

**Success Criteria:**
- Admin can publish content to an Edge Server.
- Edge Server can mirror another server over public port 22123.
- Client can download verified content from either server via outbound HTTP.

### Phase 2: Network Effects (Q3 2026)

**Goal:** Robust Subscriber Experience & Dashboard.

**New Features:**
- **Subscriber CLI (v1.5)**: Advanced resume, multi-bucket follow, and virtual symlink FS.
- **Edge Dashboard**: Web UI to monitor mirror health, bandwidth, and federated domains.
- **Private Buckets**: Transparent AES-256-GCM encryption for private buckets.
- **Mirror Discovery Heuristics**: Clients automatically find the "nearest" mirror using latency checks.

**Technical Additions:**
- **Stateless Mirror Registry**: Servers can optionally list known mirrors for a domain in the manifest.
- **Selective Mirroring UI**: Granular control over which buckets an Edge Server mirrors.

**Success Criteria:**
- Clients can discover and pull from multiple mirrored Edge Servers.
- Private content remains encrypted on mirroring servers.
- Admin can manage multiple federated domains via a single dashboard.

### Phase 3: Polish & Scale (Q4 2026)

**Goal:** High-Availability Federation for Institutions.

**Optimizations:**
- **HA-Federation**: Active-Active mirroring for massive datasets (multi-terabyte).
- **Bandwidth Throttling**: Granular controls for Edge Server operators.
- **Advanced Indexing**: Nested and recursive Merkle-DAGs for complex directory structures.
- **Protocol Hardening**: Resistance against manifest-bombing and DoS via stateless rate-limiting.

**Success Criteria:**
- Protocol sustains university-scale loads (10Gbps+).
- Deployment via Docker/systemd is standardized for Edge nodes.
- Full protocol audit for CAS integrity and cryptographic verification.

### Phase 4: Ecosystem (2027+)

**Vision Items:**
- Browser extension (intercept `neus://` URLs)
- Mobile clients (iOS/Android)
- Integration with git-lfs, rsync, etc.
- Asymmetric encryption for private sharing
- Academic partnerships (datasets, archives)
- Desktop file manager integration (Finder/Explorer)

---

## Attack Vectors & Mitigations

### 1. DNS Cache Poisoning

**Attack:** Attacker poisons DNS cache to serve fake public key

**Impact:** Could serve malicious manifest if user's resolver is compromised

**Mitigation:**
- Use DNSSEC where available
- Cache DNS lookups with TTL respect
- Allow users to pin public keys for trusted domains
- Warning if public key changes (like SSH)

### 2. Manifest Replay Attack

**Attack:** Attacker serves old manifest with outdated content

**Impact:** User downloads obsolete/vulnerable files

**Mitigation:**
- Manifests include `updated` timestamp
- Clients warn if manifest is older than locally cached version
- Require monotonically increasing version numbers

### 3. Server Manipulation

**Attack:** Malicious edge server lies about blob availability

**Impact:** Forces users to download only from origin (DoS) or other mirrors

**Mitigation:**
- Support multiple mirroring servers per domain
- Clients can ignore a specific mirror and try the origin or alternate mirrors
- Peer responses still verified against manifest hashes

### 4. Chunk Withholding

**Attack:** Peer claims to have file but never sends complete chunks

**Impact:** Wastes download bandwidth and time

**Mitigation:**
- Timeout on chunk downloads (30 seconds)
- Try alternate peers if one fails
- Blacklist peers that repeatedly fail
- Fallback to origin if all peers fail

### 5. Eclipse Attack

**Attack:** Attacker controls all edge servers a client connects to

**Impact:** Can analyze traffic patterns, track downloads

**Mitigation:**
- Clients should rotate between different mirrors
- Use HTTPS for all Edge connections
- Phase 3: Onion routing/Proxy option for Clients

### 6. Storage Exhaustion

**Attack:** Attacker publishes huge manifest, causing disk full

**Impact:** Client runs out of disk space

**Mitigation:**
- Users set max storage per domain
- Warn before downloading large buckets
- Lazy mode (don't auto-download everything)
- Monitor disk usage, pause sync if threshold reached

### 7. Private Key Compromise

**Attack:** Domain owner's Ed25519 key is stolen

**Impact:** Attacker can publish malicious manifests

**Mitigation:**
- Encourage hardware key storage (Yubikey)
- Key rotation mechanism (Phase 2)
- Clients alert on key changes
- Out-of-band verification (domain website announcement)

### 8. Malicious Content Distribution

**Attack:** Domain publishes malware, users mirror and distribute it

**Impact:** Network becomes vector for malware spread

**Mitigation:**
- Users explicitly choose what to mirror (no accidental hosting)
- Domain ownership is accountable (can be contacted/sued)
- Users can delete content from local pool anytime
- Anti-virus scanning of local pool (user choice)

---

## Open Questions for Future Versions

### 1. Manifest Update Conflicts

If multiple people have write access to a domain, how to handle conflicting manifest updates?

**Options:**
- Single canonical source (one person publishes)
- Operational transform (CRDT-style merging)
- Version branches (Git-like model)

### 2. Bandwidth Economics

Should there be incentives for seeding?

**Options:**
- Altruism only (BitTorrent model)
- Reputation system (good seeders prioritized)
- Cryptocurrency rewards (avoid complexity)
- Institutional hosting (universities seed for prestige)

### 3. Content Moderation

How to handle illegal content on the network?

**Current approach:**
- Domain owners are accountable (DNS is identity)
- Users choose what to mirror (no accidental hosting)
- Standard legal frameworks apply (DMCA, law enforcement)

**Future considerations:**
- Blocklists (optional, user-controlled)
- Relay operators can refuse to announce certain domains
- But: no central blocklist. Takedowns still happen at the registrar, the registry or an individual mirror.

### 4. Cross-Domain Discovery

How do users find interesting domains to follow?

**Phase 1:** Word of mouth, manual entry

**Future:**
- Directory services (curated lists)
- Search engines (crawl manifests)
- Social recommendations (follow what friends follow)
- RSS-like aggregators

---

## Appendix A: Wire Formats

### DNS TXT Record Format

```
_neusnet.example.com.  300  IN  TXT  "v=neus1; k=HEX_PUBLIC_KEY"

Components:
- v=neus1           : Protocol version
- k=...             : Raw 32-byte Ed25519 public key, hex (64 chars)

Example:
_neusnet.example.com. TXT "v=neus1; k=8ef05a8faa2b74020bbe744a72c0d982733422491849272696d46def034941ad"
```

### Manifest JSON Structure

```json
{
  "spec_version": "1.0",
  "domain": "example.com",
  "signature": "HEX_ED25519_SIGNATURE",
  "content": {
    "metadata": { ... },
    "buckets": [ ... ],
    "relays": [ ... ]
  }
}
```

**Signature covers:** Canonical JSON of `content` field only

**Canonicalization:** RFC 8785 (JCS) — see [Canonical Serialization](../protocol/canonical-serialization.md)

### Relay API Messages

**Announce (POST /api/announce):**
```json
{
  "domain": "example.com",
  "bucket": "datasets",
  "files": ["sha256:abc...", "sha256:def..."],
  "peer_info": {
    "ip": "auto",
    "port": 8080,
    "capabilities": ["http_range", "merkle_chunks"]
  },
  "ttl": 600
}

Response: {"status": "ok", "expires": "2026-02-10T14:40:00Z"}
```

**Query (GET /api/peers):**
```
GET /api/peers?domain=example.com&file=sha256:abc123

Response:
{
  "peers": [
    {"ip": "192.168.1.100", "port": 8080, "last_seen": "2026-02-10T14:30:00Z"},
    {"ip": "203.0.113.42", "port": 8080, "last_seen": "2026-02-10T14:28:00Z"}
  ],
  "origin": "https://example.com",
  "ttl": 300
}
```

---

## Appendix B: Reference Implementation

### Language Choice

**Recommended:** Node.js / TypeScript

**Rationale:**
- Cross-platform (Windows, macOS, Linux)
- Good networking libraries (http, dns, mdns)
- Native crypto support (Ed25519, SHA-256)
- Easy filesystem operations (fs, symlinks)
- Can package as standalone binary (pkg, nexe)

**Alternative:** Rust (for performance-critical deployments)

### Key Dependencies

```json
{
  "dependencies": {
    "@noble/ed25519": "^2.0.0",      // Ed25519 signing
    "multihashes": "^4.0.3",         // Content addressing
    "express": "^4.18.0",            // HTTP server
    "ws": "^8.16.0",                 // WebSocket
    "mdns": "^2.7.2",                // mDNS discovery
    "sqlite3": "^5.1.0",             // Local state storage
    "commander": "^11.1.0"           // CLI framework
  }
}
```

### Project Structure

```
neusnet/
├── src/
│   ├── daemon/
│   │   ├── watcher.ts       # File system watching
│   │   ├── hasher.ts        # Content addressing
│   │   ├── manifest.ts      # Manifest generation
│   │   └── sync.ts          # Update polling
│   ├── network/
│   │   ├── dns.ts           # DNS verification
│   │   ├── relay.ts         # Relay client/server
│   │   ├── peer.ts          # P2P connections
│   │   └── mdns.ts          # Local discovery
│   ├── storage/
│   │   ├── pool.ts          # Content pool management
│   │   ├── symlinks.ts      # Virtual filesystem
│   │   └── merkle.ts        # Merkle tree operations
│   ├── cli/
│   │   ├── publish.ts       # neus publish
│   │   ├── follow.ts        # neus follow
│   │   └── status.ts        # neus status
│   └── api/
│       └── server.ts        # HTTP API for clients
├── dashboard/               # React web UI
├── tests/
└── docs/
```

---

## Appendix C: Testing Strategy

### Unit Tests

- Cryptographic verification (Ed25519, SHA-256)
- Manifest parsing and validation
- Merkle tree construction and verification
- Content pool operations
- Symlink creation and resolution

### Integration Tests

- End-to-end publish workflow
- DNS → Manifest → Signature verification
- Peer discovery and connection
- Multi-source download
- Selective mirroring policies

### Network Tests

- Relay announce/query correctness
- mDNS discovery on LAN
- Bandwidth throttling
- Concurrent downloads

### Security Tests

- Invalid signature rejection
- Tampered chunk detection
- DNS cache poisoning resilience
- Relay manipulation handling
- Key rotation (Phase 2+)

### Performance Benchmarks

- Hash computation throughput
- Symlink creation speed
- Concurrent download performance
- Memory usage under load
- Disk I/O efficiency

---

## Appendix D: Deployment Scenarios

### Scenario 1: Personal Blog

**Setup:**
- Blogger runs daemon on home server
- Publishes articles, images, videos at `blog.personal.com`
- DNS points to dynamic IP (Dynamic DNS service)
- Readers mirror favorite posts

**Benefits:**
- No hosting costs
- Content preserved by fans
- Survives takedown at the origin while readers keep mirrors

### Scenario 2: University Research

**Setup:**
- University publishes datasets at `data.university.edu`
- Research labs worldwide mirror relevant datasets
- Local students download from campus mirrors (fast LAN)
- Bandwidth scales with popularity

**Benefits:**
- No data egress fees
- Faster access for collaborators
- Resilient to university server downtime

### Scenario 3: Open Source Project

**Setup:**
- Project publishes releases at `releases.project.org`
- Contributors mirror binaries
- Users download from nearest mirror
- Updates propagate through network

**Benefits:**
- No CDN costs (GitHub bandwidth limits)
- Faster downloads globally
- Decentralized distribution

### Scenario 4: Community Archive

**Setup:**
- Archive publishes at `archive.community.net`
- Volunteers mirror collections they care about
- Content survives even if archive.org goes down
- Distributed preservation

**Benefits:**
- Collective resilience
- No single point of failure
- Community ownership of culture

---

**End of Technical Specification v1.0**

---

*For implementation questions, see the Implementation Guide (coming soon).*
*For user documentation, see the User Manual (coming soon).*
*For contribution guidelines, see CONTRIBUTING.md (coming soon).*

---

## Development Guidelines

Neusnet is built natively for **Bun**. To maintain performance and consistency, follow these rules:

### Core Principles
- **Runtime**: Always use `bun` instead of Node.js.
- **Transpilation**: Do not use Babel or ESBuild manually; Bun handles TypeScript and JSX natively.
- **Environment**: Do not use `dotenv`. Bun loads `.env` files automatically.

### API Selection
- **Web Server**: Use `Bun.serve()`. It supports WebSockets, HTTPS, and routing natively. **Do not use Express.**
- **Database**: Use `bun:sqlite` for local state. **Do not use better-sqlite3.**
- **File I/O**: Prefer `Bun.file()` and `Bun.write()` over `node:fs`.
- **Scripting**: Use `Bun.$` for shell commands instead of `execa` or `child_process`.

### Testing
- **Test Runner**: Use `bun test`.
- **Framework**: Use the built-in `bun:test` module.

### Frontend (Future)
- **Bundling**: Use Bun's native bundler via `Bun.serve()` routes. **Do not use Vite or Webpack.**
- **Imports**: You can import `.tsx`, `.css`, and even `.html` directly in your TypeScript code.

