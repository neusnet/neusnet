# Running a node

| Command | Starts | Notes |
|---|---|---|
| `neus serve` | the node and the gateway | the usual choice |
| `neus node` | the node only | port `22123` |
| `neus gateway` | the gateway only | port `23221` |
| `neus dev` | `serve` under `bun --hot` | for working on the code |

The node is the peer-to-peer side (it serves manifests and blobs to other nodes). The gateway is the
web explorer and HTTP API.

All four refuse to start without a config file (`neus.conf` at the project, in `~/.neus/`, or in
`/etc/neus/`), and say so. `neus init` does not write one: copy `neus.conf.example`.

## Behind a reverse proxy
A node that others mirror from on the public internet must sit behind a TLS reverse proxy: it
terminates TLS, exposes only 443 and lets the domain host other things. Ports `22123` and `23221`
are the protocol defaults the proxy fronts, so close them on the firewall and keep both processes
on `127.0.0.1` (the default). Pulling content, or running on a private network, needs no proxy.

The proxy splits traffic by path:

| Path | Goes to |
|---|---|
| `/.well-known/neusnet/*` (manifests, `node.json`) | the node, `22123` |
| the blob path, `/neus/sha256/*` by default | the node, `22123` |
| everything else (`/dashboard/`, `/neus/`) | the gateway, `23221` |

The blob rule must match `NEUS_BLOBS_PATH`: if you change the path, change the rule. Peers then
mirror with `--peer neus://example.com` (TLS, no fallback), because they read `node.json` from
that origin; without `--peer` the domain itself is used the same way. A bare host
(`example.com`) means plain `http://example.com:22123` and fails once that port is closed.

In Docker, published ports bypass `ufw`. On a VPS publish them on loopback
(`"127.0.0.1:22123:22123"`, `"127.0.0.1:23221:23221"`) so only the proxy is reachable.

Caddy (also at the repo root as `Caddyfile.example`):

```caddy
example.com {
    encode zstd gzip

    handle /.well-known/neusnet/* {
        reverse_proxy 127.0.0.1:22123
    }
    handle /neus/sha256/* {
        reverse_proxy 127.0.0.1:22123
    }
    handle {
        reverse_proxy 127.0.0.1:23221
    }
}
```

The gateway never serves `/`, so another server can own the domain root. Send only its two
prefixes to the gateway, without stripping them (the pages link with absolute paths):

```caddy
example.com {
    encode zstd gzip

    handle /.well-known/neusnet/* {
        reverse_proxy 127.0.0.1:22123
    }
    handle /neus/sha256/* {
        reverse_proxy 127.0.0.1:22123
    }
    handle /dashboard* {
        reverse_proxy 127.0.0.1:23221
    }
    handle /neus/* {
        reverse_proxy 127.0.0.1:23221
    }
    handle {
        root * /srv/home
        file_server
    }
}
```

## The `-p` trap
`-p` is not the same everywhere:

| Command | `-p` means |
|---|---|
| `serve`, `dev`, `gateway` | the **gateway** port |
| `node` | the node (P2P) port |
| `publish` | the old name for `--at` |
| `transfer`, `mirror` | a **peer** to fetch from |

To move the node port under `serve`, set `NEUS_PORT`.

## `serve --single-process`
By default `serve` starts the node and the gateway as two separate processes and restarts either
one if it crashes. `--single-process` runs both in one process, which uses less memory and is meant
for small machines.

## Binding
Both listen on `127.0.0.1` unless `-H, --host` (or `NEUS_HOST`) says otherwise. That is what you
want behind a [reverse proxy](#behind-a-reverse-proxy). Without one, other nodes can't reach a node
bound to localhost, so a node you serve directly has to bind a reachable address.
