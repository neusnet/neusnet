# Setup

## Create an identity
```bash
neus init --domain rockberpro
```
This creates the storage root (if missing), an Ed25519 key in `identity.key`, and an empty signed
manifest for the domain. It's safe to run again: an existing key or manifest is kept.

`neus id` prints the node's public key. This is the value that goes in the domain's DNS TXT
record.

## Two different folders
| Path | What it holds |
|---|---|
| `~/neus/` (storage root) | data: `pool/`, `mirror/`, `virtual/`, and `identity.key` |
| `~/.neus/neus.conf` | settings only, no keys |

They look alike but are different things. `-s, --storage` and `NEUS_STORAGE` move the first one.
The second one is where the CLI looks for settings.

## Where settings come from
Each setting is read from the first place that sets it:

1. the environment (`NEUS_DOMAIN=rockberpro neus tree`)
2. a `neus.conf` (or `neus.config`) in the current project, found by walking up from the current
   directory
3. `~/.neus/neus.conf`
4. `/etc/neus/neus.conf`

The settings you will use:

| Setting | Default | Used by |
|---|---|---|
| `NEUS_DOMAIN` | none (`localhost` for `init`, `tree`, `publish` and `unpublish`; the last two warn) | `init`, `publish`, `unpublish`, `tree` |
| `NEUS_STORAGE` | `~/neus` | every command |
| `NEUS_PORT` | `22123` | `node` |
| `NEUS_GATEWAY_PORT` | `23221` | `serve`, `dev`, `gateway` |
| `NEUS_BLOBS_PATH` | `/neus/sha256/{hash}` | `node`, `serve`, `dev` (where the node serves blobs and announces them in `node.json`; a path ending in `{hash}`, or an `http(s)://` URL template for blobs hosted elsewhere) |
| `NEUS_HOST` | `127.0.0.1` | `serve`, `dev`, `gateway`, `node` |
| `NEUS_IGNORE` | none | `publish` (comma-separated names to skip) |

`neus.conf.example` at the repo root shows the file format.

Because the config is loaded before the flags are parsed, a domain in `~/.neus/neus.conf` becomes
the default for `neus tree` and `neus publish` without you passing anything.
