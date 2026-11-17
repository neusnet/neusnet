import { NEUS_VERSION } from "../../core/constants";
import { getStyles } from "./css/styles.css";

export function render404(path: string, domain: string): string {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>404 - Not Found - Neusnet</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600&display=swap" rel="stylesheet">
    <style>
        ${getStyles()}
    </style>
</head>
<body class="error-page">
    <div class="container">
        <div class="card">
            <div class="status-badge error">Error 404</div>
            <h1>404</h1>
            <h2>Resource Not Found</h2>
            <p>The path you are looking for does not exist in the current manifest.</p>
            <code>${Bun.escapeHTML(path)}</code>
            <a href="/dashboard/" class="btn">Back to Dashboard</a>
        </div>
        <footer>
            <span class="footer-info">${Bun.escapeHTML(domain)} &bull; Neusnet v${NEUS_VERSION}</span> &bull;
            <span class="miku-quote">"The world is hers, but she can share it with you."</span>
        </footer>
    </div>
</body>
</html>
`;
}
