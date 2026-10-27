---
name: cli-output
description: CLI terminal output — style through src/cli/utils/style.ts, never raw ANSI escapes; stderr messages are checked against stderr
metadata:
  type: feedback
paths:
  - "src/cli/utils/style.ts"
  - "src/cli/utils/cli.ts"
---

# CLI Output

Back to the [index](MEMORY.md).

All CLI colors and status symbols go through `src/cli/utils/style.ts`. Don't write raw
`\x1b[...]` color codes or status emoji (`❌ ⚠️ ✅`) in command handlers.

- `success` / `warn` / `fail` print a status line with a `figures` symbol (✔ ⚠ ✘, ASCII
  fallback on terminals without Unicode) to stdout / stderr / stderr.
- `paint(format, text)` and `brand(text)` style inline text. `brand` is `cyan`, which replaces
  the old 256-color teal (`node:util` `styleText` only knows named colors).
- `styleText` drops styling by itself when the target stream is not a TTY or `NO_COLOR` is
  set (verified on Bun 1.4.2), so there is no manual `isTTY` guard. The catch: it checks the
  stream it's given, and `paint` checks **stdout**. A styled message printed to stderr must be
  checked against stderr (as `warn` / `fail` do), or `neus x 2>err.log` writes escapes into
  the file whenever stdout is a TTY.
- `core/logger.ts` also appends to `~/neus/logs/*.log`, so messages passed to `Logger` stay unstyled.

**Known exception:** cursor control (`\r\x1b[K`) in the progress renderers
(`src/cli/utils/cli.ts`) and in `publish`/`transfer`/`mirror` line redraws. That is
rendering, not styling, and is still hand-rolled.

**Why:** hand-written escapes were duplicated per file and leaked into pipes and log files.
Double-width emoji also misaligned output.
**How to apply:** new CLI output imports from `../utils/style`; don't add new raw escapes.
