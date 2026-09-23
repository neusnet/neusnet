---
name: tsconfig-docker-gotcha
description: Why tsconfig include/exclude must not be widened — Docker volume blobs cause 4GB+ TS Language Server memory blowup
metadata:
  type: feedback
paths:
  - "tsconfig.json"
  - ".vscode/settings.json"
---

# tsconfig Docker gotcha

Back to the [index](MEMORY.md).

`tsconfig.json` uses `include: ["src", "test"]` and excludes `docker`/`node_modules`/`storage`. **Do not widen `include` or remove the `docker` exclude.**

**Why:** `docker/volumes/` holds thousands of sharded CAS blobs (potentially GBs). The host TS Language Server recursively scans for `.ts` files and sets `inotify` watches on every dir — walking that volume balloons `tsserver` to 4GB+ RAM and exhausts file handles, freezing the IDE. `.vscode/settings.json` `files.watcherExclude` reinforces this at the editor level.

**How to apply:** keep the whitelist strict; if you need TS to see new dirs, add specific paths to `include`, never broaden to the repo root. Full writeup in `TROUBLESHOOTING.md`. Related layout in [[cas-storage]].
