---
name: gateway-ui
description: Gateway HTML templates — every interpolated value is untrusted and must be escaped (peer-controlled names under /mirror/)
metadata:
  type: feedback
paths:
  - "src/server/templates/**"
---

# Gateway UI

Back to the [index](MEMORY.md).

The gateway (port 23221, `src/server/gateway.ts`) renders HTML from plain template literals in
`src/server/templates/`. No framework, no auto-escaping.

- Routes: dashboard at `/dashboard/` (`/dashboard` redirects), explorer at `/neus/`. The gateway
  never serves `/`, so the domain root stays free for another server (a home page) in front of it.
  Templates link with absolute paths, so a proxy must forward these prefixes unstripped.
- **Escape every interpolated value** with `Bun.escapeHTML` — paths, names, hashes, domains,
  error messages. File and folder names under `/mirror/<domain>/` come from other peers'
  manifests, so an unescaped name is stored XSS in the viewer's gateway origin. See [[mirror-vfs]].
- **Never inline values into JS handlers** (`onclick="f('${x}')"`): the browser decodes
  `&#x27;` back to `'` before the JS runs, so escaping doesn't help there. Put the value in a
  `data-*` attribute and read `this.dataset.*`.
- `href`s built with per-segment `encodeURIComponent` are already safe.
- Explorer thumbnails are browser-native: `<img loading="lazy">` / `<video preload="metadata">`
  pointed at the file URL (served inline with Range support). `mime_type` is peer-controlled
  too — branch on it (`startsWith("image/")`), never interpolate it. On `loadedmetadata` the
  page script seeks videos to `min(10% of duration, 5s)` to skip black intro frames; `#t=0.1`
  stays as the no-JS fallback.
- `renderFooter(info)` takes pre-built HTML (`&bull;`) — escape values at the call site.

**Why:** names are attacker-controlled once a node mirrors a peer.
**How to apply:** any new `${...}` in a template gets `esc(...)`; `ui.test.ts` has a regression test with a hostile name.
