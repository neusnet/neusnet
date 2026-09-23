---
name: wire-protocol
description: The two HTTP endpoints the daemon serves — manifest discovery and range-capable blob fetch — plus the signature-skip escape hatch
metadata:
  type: reference
paths:
  - "src/server/protocol.ts"
  - "src/core/utils/network.ts"
  - "src/cli/transfer/**"
---

# Wire Protocol

Back to the [index](MEMORY.md).

The P2P wire protocol is stateless HTTP/1.1 (`src/server/protocol.ts`, `handleProtocolRequest`). Exactly two endpoints:

- **`GET /.well-known/neusnet.manifest.json`** → the signed domain manifest (`respondWithManifest`). This is how a peer discovers a domain's buckets. Path is `MANIFEST_PATH` constant. See [[manifest-signing]].
- **`GET /neus/sha256/:hash`** → a raw blob from the pool (`respondWithBlob`, `src/core/utils/network.ts`). **Supports HTTP Range requests** (partial/resumable transfer) with boundary checks. Served from the sharded pool — see [[cas-storage]].

Anything else returns `null` (falls through to the gateway/404).

**Escape hatch, use with care**: `mirror` and `transfer` accept `--skip-verify`, which bypasses manifest signature verification and prints a loud `⚠️ WARNING` (`mirror` says the identity is UNVERIFIED; `transfer` also skips DNS identity resolution). Code: `src/cli/mirror/mirror.ts`, `src/cli/transfer/transfer.ts`. Default is verify-on; only skip for trusted/testing peers.

Also in-repo: a tree-sitter **MCP code-awareness server** (`src/mcp/server.ts`, `bun run mcp`) exposing `list_docs`, `parse_ast`, `get_symbols`, `find_definition`, `find_references` for TS/TSX/JS. Ports in [[ports-paths]].
