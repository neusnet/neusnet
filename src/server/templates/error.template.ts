import { NEUS_VERSION } from "../../core/constants";
import { getStyles } from "./css/styles.css";
import { renderFooter } from "./parts/footer";

/**
 * Modern, high-aesthetic Error Template for the Neusnet Gateway.
 * Highlights protocol inconsistencies (like missing Merkle shards) with style.
 */
export function renderError(
  title: string,
  message: string,
  code?: string,
  domain: string = "neusnet.local"
): string {
  const esc = Bun.escapeHTML;

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Neusnet Protocol Error - ${esc(title)}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600&display=swap" rel="stylesheet">
    <style>
        ${getStyles()}
    </style>
</head>
<body class="error-page">
    <div class="container">
        <div class="status-badge error">Protocol Violation</div>
        <h1>${esc(title)}</h1>
        <h2>${esc(message)}</h2>
        ${code ? `<code>${esc(code)}</code>` : ""}

        <p>This usually happens when the storage pool is manually modified or when a manifest becomes stale.</p>

        <a href="/dashboard/" class="btn">Return to Dashboard</a>

        ${renderFooter(`Node ID: ${esc(domain)} &bull; Neusnet v${NEUS_VERSION}`, true)}
    </div>
</body>
</html>
`;
}
