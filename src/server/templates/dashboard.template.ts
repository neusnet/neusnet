import { formatBytes } from "../../core/utils/format";
import type { ServerContext } from "../../types";

export function renderDashboard(context: ServerContext): string {
  const fileCount = context.paths.size;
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
        :root {
            --bg: #0a0a0c;
            --card: rgba(255, 255, 255, 0.03);
            --border: rgba(255, 255, 255, 0.08);
            --text: #e0e0e6;
            --accent: #00ffcc;
            --accent-glow: rgba(0, 255, 204, 0.3);
        }
        * {
            box-sizing: border-box;
        }
        body {
            margin: 0;
            padding: 0;
            background-color: var(--bg);
            background-image:
                radial-gradient(circle at 20% 20%, rgba(93, 93, 255, 0.05) 0%, transparent 40%),
                radial-gradient(circle at 80% 80%, rgba(200, 50, 255, 0.05) 0%, transparent 40%);
            color: var(--text);
            font-family: 'Outfit', sans-serif;
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
            overflow-x: hidden;
        }
        .container {
            max-width: 640px;
            width: 100%;
            padding: 40px 20px;
            text-align: center;
        }
        .card {
            background: var(--card);
            backdrop-filter: blur(25px);
            -webkit-backdrop-filter: blur(25px);
            border: 1px solid var(--border);
            border-radius: 40px;
            padding: 50px 40px;
            box-shadow: 0 40px 100px rgba(0, 0, 0, 0.6);
            transition: transform 0.3s ease, box-shadow 0.3s ease;
        }
        .card:hover {
            border-color: rgba(0, 255, 204, 0.2);
            box-shadow: 0 40px 120px rgba(0, 0, 0, 0.7), 0 0 30px rgba(0, 255, 204, 0.05);
        }
        h1 {
            font-size: 3.5rem;
            margin: 0 0 10px 0;
            font-weight: 600;
            letter-spacing: -0.05em;
            background: linear-gradient(135deg, #fff 30%, var(--accent) 100%);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            filter: drop-shadow(0 0 15px rgba(255,255,255,0.1));
        }
        .status-badge {
            display: inline-flex;
            align-items: center;
            padding: 6px 18px;
            background: rgba(0, 255, 136, 0.1);
            color: #00ff88;
            border: 1px solid rgba(0, 255, 136, 0.2);
            border-radius: 100px;
            font-size: 0.75rem;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.15em;
            margin-bottom: 24px;
            box-shadow: 0 0 20px rgba(0, 255, 136, 0.05);
        }
        .stats-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 16px;
            margin: 32px 0;
        }
        .stat-item {
            background: rgba(255, 255, 255, 0.015);
            border: 1px solid var(--border);
            border-radius: 24px;
            padding: 24px 20px;
            transition: all 0.3s ease;
        }
        .stat-item:hover {
            background: rgba(255, 255, 255, 0.03);
            border-color: rgba(255, 255, 255, 0.15);
            transform: translateY(-2px);
        }
        .stat-value {
            font-size: 1.6rem;
            font-weight: 600;
            display: block;
            color: var(--accent);
            text-shadow: 0 0 15px rgba(0, 255, 204, 0.3);
            margin-bottom: 4px;
        }
        .stat-label {
            font-size: 0.7rem;
            opacity: 0.4;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.1em;
        }
        .btn {
            display: inline-block;
            width: 100%;
            background: linear-gradient(135deg, #00ffcc 0%, #00ccff 100%);
            color: #050505;
            text-decoration: none;
            padding: 20px 32px;
            border-radius: 20px;
            font-weight: 800;
            transition: all 0.4s cubic-bezier(0.165, 0.84, 0.44, 1);
            box-shadow: 0 10px 30px rgba(0, 255, 204, 0.2);
            text-transform: uppercase;
            letter-spacing: 0.1em;
            font-size: 0.9rem;
        }
        .btn:hover {
            transform: translateY(-4px);
            box-shadow: 0 20px 40px rgba(0, 255, 204, 0.4);
            filter: brightness(1.1);
        }
        .miku-quote {
            font-size: 0.9rem;
            font-style: italic;
            color: rgba(0, 255, 204, 0.5);
            display: block;
            margin-top: 10px;
            transition: all 0.4s ease;
            text-shadow: 0 0 10px rgba(0, 255, 204, 0.2);
            cursor: default;
        }
        .miku-quote:hover {
            color: rgba(0, 255, 204, 0.9);
            text-shadow: 0 0 15px rgba(0, 255, 204, 0.6);
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="card">
            <div class="status-badge">Node Status: Active</div>
            <h1>Neusnet</h1>
            <div style="margin-bottom: 32px;">
                <span class="miku-quote" style="margin-top: 0;">"The world is hers, but she can share it with you."</span>
                <span style="opacity: 0.6; font-size: 0.85rem; display: block; margin-top: 20px;">Protocol Node v1.0-Alpha</span>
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
        <footer style="margin-top: 40px; font-size: 0.8rem; opacity: 0.3;">
            PROTOCOL GATEWAY &bull; IDENTITY: ${context.domain}
        </footer>
    </div>
</body>
</html>
`;
}
