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

The gateway (port 3000, `src/server/gateway.ts`) renders HTML from plain template literals in
`src/server/templates/`. No framework, no auto-escaping.

- **Escape every interpolated value** with `Bun.escapeHTML` — paths, names, hashes, domains,
  error messages. File and folder names under `/mirror/<domain>/` come from other peers'
  manifests, so an unescaped name is stored XSS in the viewer's gateway origin. See [[mirror-vfs]].
- **Never inline values into JS handlers** (`onclick="f('${x}')"`): the browser decodes
  `&#x27;` back to `'` before the JS runs, so escaping doesn't help there. Put the value in a
  `data-*` attribute and read `this.dataset.*`.
- `href`s built with per-segment `encodeURIComponent` are already safe.
- `renderFooter(info)` takes pre-built HTML (`&bull;`) — escape values at the call site.

**Why:** names are attacker-controlled once a node mirrors a peer.
**How to apply:** any new `${...}` in a template gets `esc(...)`; `ui.test.ts` has a regression test with a hostile name.
