import { NEUS_VERSION } from "../../core/constants";
import { formatBytes } from "../../core/utils/format";
import type { ServerContext } from "../../types";
import { getStyles } from "./css/styles.css";
import { renderFooter } from "./parts/footer";

export function renderDashboard(context: ServerContext): string {
  const fileCount = context.fileCount;
  const formattedSize = formatBytes(context.totalSize);

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Neusnet Node Dashboard</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600&display=swap" rel="stylesheet">
    <style>
        ${getStyles()}
    </style>
</head>
<body class="dashboard-page">
    <div class="container">
        <div class="card">
            <div class="status-badge">Node Status: Active</div>
            <h1>Neusnet</h1>
            <div style="margin-bottom: 32px;">
                <span class="miku-quote" style="margin-top: 0;">"The world is hers, but she can share it with you."</span>
                <span style="opacity: 0.6; font-size: 0.85rem; display: block; margin-top: 20px;">Protocol Node v${NEUS_VERSION}</span>
            </div>

            <div class="stats-grid">
                <div class="stat-item">
                    <span class="stat-value">${context.bucketCount}</span>
                    <span class="stat-label">Active Buckets</span>
                </div>
                <div class="stat-item">
                    <span class="stat-value">${formattedSize}</span>
                    <span class="stat-label">Total Data</span>
                </div>
                <div class="stat-item" style="grid-column: span 2;">
                    <span class="stat-value" style="font-size: 1.2rem;">${fileCount}</span>
                    <span class="stat-label">Total Files Across All Buckets</span>
                </div>
            </div>

            <a href="/neus/" class="btn">Launch Gateway Explorer</a>
        </div>
        ${renderFooter(`Neusnet Gateway &bull; Node Id: ${context.domain}`)}
    </div>
</body>
</html>
`;
}
