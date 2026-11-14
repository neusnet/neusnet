<div align="center">
  <img src="resources/img/neusnet-logo.png" width="400" alt="Neusnet Logo"><br>
  <small><i>Note: The figure represents an 17th-century British Royal Navy Captain. See <a href="./BRAND.md">BRAND.md</a> for the name and the logo.</i></small><br><br>

  <h1>Neusnet</h1>

<i>"The world is hers, but she can share it with you."</i><br>

<strong>The Domain-Anchored Content Distribution Protocol</strong><br><br>

  <img src="https://img.shields.io/badge/License-Apache_2.0-blue.svg" alt="License">
  <img src="https://img.shields.io/badge/Status-In_Development-orange.svg" alt="Status">
  <img src="https://img.shields.io/badge/Version-1.0.0--alpha-blue.svg" alt="Version">
  <img src="https://img.shields.io/badge/Default_Port-22123-77dddd" alt="Default Port">
</div>

---

## What Is Neusnet?

Neusnet is a **domain-anchored, federated content distribution protocol**. A domain name acts as a
distributed filesystem: the owner publishes files, and anyone can mirror them and serve them on.

- **Identity**: a DNS TXT record holds the domain's Ed25519 public key (`neus://domain.com`).
- **Content**: files are stored by SHA-256 hash and listed in a signed Merkle-DAG manifest.
- **Transport**: stateless HTTP/1.1, with Range support for resumable downloads.
- **Runtime**: [Bun](https://bun.sh), written in TypeScript.

No blockchain, no tokens. Why it exists and where it is going: [MANIFESTO.md](./MANIFESTO.md).

---

## Status

**Alpha (1.0.0-alpha).** The protocol and the CLI can change.

**Working**

- Content-addressed pool storage with sharding
- Deterministic manifest generation and Ed25519 signing
- DNS-anchored identity verification, with rollback protection on `mirror`
- `publish` / `unpublish`, `transfer`, `mirror` / `unmirror`, `verify`, `tree`, `export`
- Zero-copy VFS bridge (symlinks into the pool)
- Garbage collection of orphaned blobs (`neus gc`)
- HTTP Range requests, served and resumed
- Gateway with a web explorer

**Not built yet**

- Background sync and automated polling
- Lazy hydration for the VFS
- Selective syncing by bucket or folder (`mirror --at <path>` takes one subtree today)
- Client-side encryption

---

## Install

There is no published package yet; run it from source.

```bash
git clone https://github.com/neusnet/neusnet.git
cd neusnet
bun install

bun ./src/cli/index.ts --help     # or: bun run neus --help
```

You need [Bun](https://bun.sh). `flatc` (the FlatBuffers compiler) is only needed if you change the
`.fbs` schema. A domain is only needed to publish.

To build a standalone binary:

```bash
bun run compile     # dist/neus (linux-x64 target)
```

The examples below use `neus` for `bun ./src/cli/index.ts`.

---

## Quick Start

### Publish

```bash
# 1. Create an identity: Ed25519 key + empty signed manifest, in ~/neus/
neus init --domain yourdomain.com

# 2. Print the public key and the DNS record to add
neus id
#    _neusnet.yourdomain.com TXT "v=neus1; k=<PUBLIC_KEY_HEX>"

# 3. Publish a folder into a bucket
neus publish ./docs --bucket public --at collection

# 4. Serve it (copy neus.conf.example to ~/.neus/neus.conf first)
neus serve
```

The content is addressed as `neus://yourdomain.com/public/collection/`.

### Fetch

```bash
# One resource, copied out to a folder
neus transfer neus://example.com/docs/report.pdf -o ./downloads

# A whole domain, kept in the local pool (and served to others)
neus mirror example.com

# Symlink view of the mirrored domain, under ~/neus/virtual/
neus vfs --mirror example.com

# Check every blob of a saved manifest against its hash
neus verify example.com
```

Every command and flag: [docs/cli/](./docs/cli/.cli.md).

---

## How It Works

### 1. Identity through DNS

A domain proves ownership by publishing its public key in DNS:

```
_neusnet.example.com. IN TXT "v=neus1; k=HEX_PUBLIC_KEY"
```

### 2. Content addressing

Files are stored by SHA-256 hash, which gives:

- Integrity: a corrupted blob is detected by its hash
- Deduplication: the same file is stored once
- Immutability: a changed file is a different hash

### 3. Signed manifests

A node serves the signed manifest of every domain it carries, its own included, at:

```
http://example.com:22123/.well-known/neusnet/domains/example.com/manifest.json
```

A client checks that the manifest's Ed25519 signature matches the key in the domain's DNS record,
then walks the Merkle-DAG of bucket indexes, verifying each against its hash.

### 4. Fetching

`mirror` downloads the manifest and the bucket indexes, then requests the missing blobs with plain
HTTP GET, from the domain itself or from the peers you list with `-p`. A pull needs no open port;
a node that others mirror from does.

### 5. Ports

| Port | What | Env |
|---|---|---|
| `22123` | node: serves manifests and blobs to peers | `NEUS_PORT` |
| `23221` | gateway: web explorer and HTTP API | `NEUS_GATEWAY_PORT` |

Why `22123`: [docs/architecture/port-strategy.md](./docs/architecture/port-strategy.md).

---

## Storage

Two folders, not to be confused:

| Path | Holds |
|---|---|
| `~/neus/` (storage root, `NEUS_STORAGE`) | data: `pool/`, `mirror/`, `virtual/`, `subscriptions.json`, and `identity.key` |
| `~/.neus/neus.conf` | settings only, no keys |

```
~/neus/
├── identity.key       # Ed25519 private key
├── subscriptions.json # domains this node mirrors
├── pool/              # content-addressed storage
│   └── sha256/        # files sharded by hash (ab/cd/ef/...)
├── mirror/            # manifests and indexes of other domains
└── virtual/           # symlinked, user-facing view
    └── mirror/
        └── domain.com/
            └── file.txt → ../../../pool/sha256/abc123...
```

Files in `virtual/` are symlinks into `pool/`, so the same file can appear in many places and take
disk space once.

---

## Security

**What Neusnet protects against**

- Content tampering: every blob is verified against its hash
- Impersonation: the manifest signature must match the key in the domain's DNS record
- Manifest rollback: `mirror` refuses an older manifest than the local copy (`--allow-rollback` overrides)

**What it does not protect against**

- Domain hijacking: DNSSEC and registrar monitoring are recommended
- Compromised keys: whoever holds `identity.key` can publish as the domain
- Mirror DoS: fall back to the origin server

Everything published is public. There is no encryption yet, so don't publish anything you need to
keep private.

---

## FAQ

**Do I need to port-forward?**
Not to pull content: that is outbound HTTP. A node that others mirror from on the public internet
must sit behind a TLS reverse proxy: open `443` to the proxy and leave the node (`22123`) and
gateway (`23221`) on `127.0.0.1`, closed to the internet. See
[Behind a reverse proxy](docs/cli/running.md#behind-a-reverse-proxy).

**How is this different from Syncthing?**
Syncthing syncs private devices. Neusnet distributes public content to any number of subscribers.

---

## Technology

- Runtime: Bun
- Language: TypeScript
- Signatures: Ed25519 (`@noble/ed25519`)
- Index format: FlatBuffers
- CLI: commander

---

## Documentation

- [CLI guide](./docs/cli/.cli.md)
- [Technical specification](./docs/architecture/technical-spec.md)
- [Architecture notes](./docs/architecture/)
- [Manifesto](./MANIFESTO.md): vision and roadmap
- [Brand](./BRAND.md): the name and the logo
- [Contributing](./CONTRIBUTING.md)

---

## Contributing

Read [CONTRIBUTING.md](./CONTRIBUTING.md) first: it covers issue-first changes and how
contributions are reviewed.

## License

Apache License 2.0. See [LICENSE](./LICENSE) and [NOTICE](./NOTICE).

## Acknowledgments

Inspired by DNS, Usenet and HTTP, and built on Bun.
