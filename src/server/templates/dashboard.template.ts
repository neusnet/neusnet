import type { ServerContext } from "../../types";

export function renderDashboard(context: ServerContext): string {
  const fileCount = context.paths.size;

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
        body {
            margin: 0;
            padding: 40px 20px;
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
        }
        .container {
            max-width: 600px;
            width: 100%;
            text-align: center;
        }
        .card {
            background: var(--card);
            backdrop-filter: blur(20px);
            border: 1px solid var(--border);
            border-radius: 32px;
            padding: 60px 40px;
            box-shadow: 0 40px 80px rgba(0, 0, 0, 0.5);
        }
        h1 {
            font-size: 3rem;
            margin: 0 0 10px 0;
            letter-spacing: -0.04em;
            background: linear-gradient(135deg, #fff 0%, var(--accent) 100%);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
        }
        .status-badge {
            display: inline-flex;
            align-items: center;
            padding: 6px 16px;
            background: rgba(0, 255, 136, 0.1);
            color: #00ff88;
            border-radius: 100px;
            font-size: 0.8rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.1em;
            margin-bottom: 30px;
        }
        .stats-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 20px;
            margin: 40px 0;
        }
        .stat-item {
            background: rgba(255, 255, 255, 0.02);
            border: 1px solid var(--border);
            border-radius: 20px;
            padding: 20px;
        }
        .stat-value {
            font-size: 1.5rem;
            font-weight: 600;
            display: block;
            color: var(--accent);
            text-shadow: 0 0 10px rgba(0, 255, 204, 0.2);
        }
        .stat-label {
            font-size: 0.8rem;
            opacity: 0.5;
            text-transform: uppercase;
        }
        .btn {
            display: block;
            background: linear-gradient(135deg, #00ffcc 0%, #00ccff 100%);
            color: #050505;
            text-decoration: none;
            padding: 18px 32px;
            border-radius: 16px;
            font-weight: 700;
            transition: all 0.3s ease;
            box-shadow: 0 10px 25px rgba(0, 255, 204, 0.2);
            text-transform: uppercase;
            letter-spacing: 0.05em;
        }
        .btn:hover {
            transform: translateY(-2px);
            box-shadow: 0 15px 35px rgba(0, 255, 204, 0.4);
            filter: brightness(1.1);
        }
        .miku-quote {
            font-size: 0.85em;
            font-style: italic;
            color: rgba(0, 255, 204, 0.4);
            display: block;
            margin-top: 12px;
            transition: all 0.4s ease;
            text-shadow: 0 0 8px rgba(0, 255, 204, 0.25);
            cursor: default;
        }
        .miku-quote:hover {
            color: rgba(0, 255, 204, 0.8);
            text-shadow: 0 0 12px rgba(0, 255, 204, 0.5);
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="card">
            <div class="status-badge">Node Status: Active</div>
            <h1>Neusnet</h1>
            <div style="margin-bottom: 40px;">
                <span class="miku-quote" style="margin-top: 0;">"The world is hers, but she can give it to you."</span>
                <span style="opacity: 0.6; font-size: 0.85rem; display: block; margin-top: 32px;">Protocol Node v1.0-Alpha</span>
            </div>

            <div class="stats-grid">
                <div class="stat-item">
                    <span class="stat-value">${context.bucketCount}</span>
                    <span class="stat-label">Active Buckets</span>
                </div>
                <div class="stat-item">
                    <span class="stat-value">${(context.totalSize / (1024 * 1024)).toFixed(2)} MB</span>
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
