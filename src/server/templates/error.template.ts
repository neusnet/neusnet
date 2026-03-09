import { getStyles } from "./css/styles.css";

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
  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Neusnet Protocol Error - ${title}</title>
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
        <h1>${title}</h1>
        <h2>${message}</h2>
        ${code ? `<code>${code}</code>` : ""}

        <p>This usually happens when the storage pool is manually modified or when a manifest becomes stale.</p>

        <a href="/" class="btn">Return to Dashboard</a>

        <footer>
            <span class="footer-info">Node ID: ${domain} &bull; Neusnet v1.0-Alpha</span>
            <span class="miku-quote">"The world is hers, but she can share it with you."</span>
        </footer>
    </div>
</body>
</html>
`;
}
