export function renderExplorer(decodedPath: string, items: string[]): string {
  const breadcrumb = (() => {
      const pathParts = decodedPath.split("/").filter(Boolean);
      let bc = `<a href="/" class="bc-link">Dashboard</a>`; // Points back to root UI
      let current = "/neus"; // The protocol gateway base

      // Add "Protocol Gateway" as the first step after Dashboard
      bc += ` &gt; <a href="${current}/" class="bc-link">Explorer</a>`;
      for (const part of pathParts) {
          current += `/${part}`;
          bc += ` &gt; <a href="${current}/" class="bc-link">${part}</a>`;
      }
      return bc;
  })();

    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Neusnet Explorer - ${decodedPath}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600&display=swap" rel="stylesheet">
    <style>
        :root {
            --bg: #0a0a0c;
            --card: rgba(255, 255, 255, 0.03);
            --border: rgba(255, 255, 255, 0.08);
            --text: #e0e0e6;
            --accent: #5d5dff;
            --accent-glow: rgba(93, 93, 255, 0.3);
        }
        .bc-link {
            color: inherit;
            text-decoration: none;
            opacity: 0.6;
            transition: all 0.2s ease;
        }
        .bc-link:hover {
            opacity: 1;
            color: var(--accent);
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
        }
        .container {
            max-width: 900px;
            margin: 0 auto;
        }
        header {
            margin-bottom: 40px;
        }
        h1 {
            font-size: 2.5rem;
            font-weight: 600;
            margin: 0 0 10px 0;
            letter-spacing: -0.02em;
        }
        .breadcrumb {
            color: rgba(255, 255, 255, 0.5);
            font-size: 0.9rem;
        }
        .explorer {
            background: var(--card);
            backdrop-filter: blur(12px);
            border: 1px solid var(--border);
            border-radius: 20px;
            overflow: hidden;
            box-shadow: 0 20px 40px rgba(0, 0, 0, 0.4);
        }
        .item-row {
            display: flex;
            align-items: center;
            border-bottom: 1px solid var(--border);
            transition: all 0.2s ease;
        }
        .item-row:last-child { border-bottom: none; }
        .item-row:hover {
            background: rgba(255, 255, 255, 0.05);
        }
        .item-link {
            display: flex;
            align-items: center;
            padding: 16px 24px;
            text-decoration: none;
            color: var(--text);
            flex-grow: 1;
            transition: padding-left 0.2s ease;
        }
        .item-row:hover .item-link {
            padding-left: 28px;
        }
        .icon {
            width: 32px;
            height: 32px;
            margin-right: 16px;
            display: flex;
            align-items: center;
            justify-content: center;
            background: rgba(255, 255, 255, 0.05);
            border-radius: 8px;
            font-size: 1.2rem;
        }
        .name {
            flex-grow: 1;
            font-weight: 400;
        }
        .download-btn {
            padding: 0 24px;
            color: rgba(255, 255, 255, 0.3);
            text-decoration: none;
            transition: all 0.2s ease;
            display: flex;
            align-items: center;
            align-self: stretch;
        }
        .download-btn:hover {
            color: var(--accent);
            background: rgba(255, 255, 255, 0.05);
        }
        .parent-link {
            color: var(--accent);
            font-weight: 600;
            font-size: 0.9rem;
            margin-bottom: 10px;
            display: inline-block;
            text-decoration: none;
        }
        footer {
            margin-top: 40px;
            text-align: center;
            font-size: 0.8rem;
            color: rgba(255, 255, 255, 0.3);
            text-transform: uppercase;
            letter-spacing: 0.1em;
        }
    </style>
</head>
<body>
    <div class="container">
        <header>
            <h1>Neusnet Explorer</h1>
            <div class="breadcrumb">${breadcrumb}</div>
        </header>
        ${decodedPath !== "/" ? '<a href=".." class="parent-link">← Back to Parent</a>' : ""}

        <div class="explorer">
            ${items.map(item => {
                const isDir = item.endsWith("/");
                const name = isDir ? item.slice(0, -1) : item;
                const icon = isDir ? "📁" : "📄";
                return `
                <div class="item-row">
                    <a href="${item}" class="item-link" ${isDir ? "" : 'target="_blank" rel="noopener noreferrer"'}>
                        <span class="icon">${icon}</span>
                        <span class="name">${name}</span>
                    </a>
                    ${isDir ? "" : `
                    <a href="${item}" download class="download-btn" title="Download">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                    </a>`}
                </div>`;
            }).join("")}
        </div>
        <footer>
            Node ID: example.local &bull; Neusnet v1.0-Alpha
        </footer>
    </div>
</body>
</html>
`;
}
