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
Both listen on `127.0.0.1` unless `-H, --host` (or `NEUS_HOST`) says otherwise. Other nodes can't
reach a node bound to localhost.
