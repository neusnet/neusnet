export function renderExplorer(decodedPath: string, items: string[]): string {
    const breadcrumb = (() => {
        const pathParts = decodedPath.split("/").filter(Boolean);
        let bc = `<a href="/" class="bc-link">Protocol Gateway</a>`;
        let current = "";
        for (const part of pathParts) {
            current += `/${part}`;
            bc += ` &gt; <a href="${current}/" class="bc-link">${part}</a>`;
        }
        return bc;
    })();

    const listItems = items.map(item => {
        const isDir = item.endsWith("/");
        const name = isDir ? item.slice(0, -1) : item;
        const icon = isDir ? "📁" : "📄";
        return `
        <a href="${item}" class="item">
            <span class="icon">${icon}</span>
            <span class="name">${name}</span>
        </a>`;
    }).join("");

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
        .item {
            display: flex;
            align-items: center;
            padding: 16px 24px;
            text-decoration: none;
            color: var(--text);
            border-bottom: 1px solid var(--border);
            transition: all 0.2s ease;
        }
        .item:last-child { border-bottom: none; }
        .item:hover {
            background: rgba(255, 255, 255, 0.05);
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
            ${listItems}
        </div>
        <footer>
            Node ID: example.local &bull; Neusnet v1.0-Alpha
        </footer>
    </div>
</body>
</html>
`;
}
