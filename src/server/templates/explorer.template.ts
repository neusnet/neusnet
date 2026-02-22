export function renderExplorer(
  decodedPath: string,
  items: { name: string, hash?: string, protocolPath?: string }[],
  domain: string
): string {
  const breadcrumb = (() => {
    const pathParts = decodedPath.split("/").filter(Boolean);
    let bc = `<a href="/" class="bc-link">Dashboard</a>`; // Points back to root UI
    let current = "/neus"; // The protocol gateway base

    // Add "Protocol Gateway" as the first step after Dashboard
    bc += ` &gt; <a href="${current}/" class="bc-link">Explorer</a>`;
    for (const part of pathParts) {
      const encodedPart = encodeURIComponent(part);
      current += `/${encodedPart}`;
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
            --accent: #00ffcc;
            --accent-glow: rgba(0, 255, 204, 0.3);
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
                radial-gradient(circle at 20% 20%, rgba(0, 255, 204, 0.05) 0%, transparent 40%),
                radial-gradient(circle at 80% 80%, rgba(0, 204, 255, 0.05) 0%, transparent 40%);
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
        .actions {
            display: flex;
            align-items: stretch;
            align-self: stretch;
        }
        .action-btn {
            background: none;
            border: none;
            cursor: pointer;
            padding: 0 16px;
            color: rgba(255, 255, 255, 0.3);
            transition: all 0.2s ease;
            display: flex;
            align-items: center;
            font-family: inherit;
        }
        .action-btn:hover {
            color: var(--accent);
            background: rgba(255, 255, 255, 0.05);
        }
        .action-btn.success {
            color: #4CAF50;
        }
        .short-hash {
            font-size: 0.7rem;
            font-family: monospace;
            opacity: 0.6;
            margin-right: 8px;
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
        .footer-info {
            transition: all 0.3s ease;
            cursor: default;
        }
        .footer-info:hover {
            color: #fff;
            text-shadow: 0 0 10px var(--accent-glow);
        }
        /* Search Bar Styles */
        .search-container {
            margin-bottom: 20px;
            position: relative;
        }
        .search-input {
            width: 100%;
            padding: 14px 20px 14px 44px;
            background: rgba(255, 255, 255, 0.05);
            border: 1px solid var(--border);
            border-radius: 12px;
            color: var(--text);
            font-family: inherit;
            font-size: 0.95rem;
            outline: none;
            transition: all 0.2s ease;
            box-sizing: border-box;
        }
        .search-input:focus {
            background: rgba(255, 255, 255, 0.08);
            border-color: var(--accent);
            box-shadow: 0 0 15px var(--accent-glow);
        }
        .search-icon {
            position: absolute;
            left: 16px;
            top: 50%;
            transform: translateY(-50%);
            opacity: 0.3;
            pointer-events: none;
        }
        .miku-quote {
            text-transform: none;
            letter-spacing: normal;
            font-style: italic;
            color: rgba(0, 255, 204, 0.2);
            margin-left: 10px;
            transition: all 0.4s ease;
            text-shadow: 0 0 8px rgba(0, 255, 204, 0.1);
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
        <header>
            <h1>Neusnet Explorer</h1>
            <div class="breadcrumb">${breadcrumb}</div>
        </header>
        ${decodedPath !== "/" ? '<a href=".." class="parent-link">← Back to Parent</a>' : ""}

        <div class="search-container">
            <svg class="search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
            <input type="text" id="searchInput" class="search-input" placeholder="Filter files and folders..." onkeyup="filterItems()">
        </div>

        <div class="explorer">
        ${items.length === 0
      ? '<div style="padding: 40px; text-align: center; opacity: 0.5;">This pool is currently empty. Use <code>neus publish</code> to add content!</div>'
      : items.map(item => {
        const isDir = item.name.endsWith("/");
        const name = isDir ? item.name.slice(0, -1) : item.name;
        const icon = isDir ? "📁" : "📄";
        const shortHash = item.hash ? `${item.hash.substring(0, 15)}...` : "";

        const encodedName = item.name.split('/').map(seg => encodeURIComponent(seg)).join('/');

        return `
                <div class="item-row">
                    <a href="${encodedName}" class="item-link" ${isDir ? "" : 'target="_blank" rel="noopener noreferrer"'}>
                        <span class="icon">${icon}</span>
                        <span class="name">${name}</span>
                    </a>
                    <div class="actions">
                        <button class="action-btn" onclick="copyText('${item.protocolPath}', this)" title="Copy Protocol Path: ${item.protocolPath}">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                        </button>
                        ${isDir ? "" : `
                        <button class="action-btn" onclick="copyText('${item.hash}', this)" title="Copy Hash: ${item.hash}">
                            <span class="short-hash">${shortHash}</span>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                        </button>`}
                        <button class="action-btn delete-btn"
                            onclick="unpublishItem('${item.protocolPath}', this)"
                            title="Unpublish Resource">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                            </svg>
                        </button>
                        <a href="${encodedName}${isDir ? '?download=1' : ''}" download="${name}${isDir ? '.tar' : ''}" class="download-btn" title="Download">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2-2H5a2 2 0 0 1-2-2v4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                        </a>
                    </div>
                </div>`;
      }).join("")}
        </div>
        <footer>
            <span class="footer-info">Node ID: ${domain} &bull; Neusnet v1.0-Alpha</span> &bull;
            <span class="miku-quote">"The world might be hers, but Neusnet makes it yours."</span>
        </footer>
    </div>

    <script>
      /**
       * Copies the given text to the clipboard.
       * @param {string} text - The text to copy.
       * @param {HTMLElement} btn - The button element that triggered the action.
       */
      function copyText(text, btn) {
        navigator.clipboard.writeText(text).then(() => {
          const originalHtml = btn.innerHTML;
          btn.classList.add('success');
          btn.innerHTML = '<span style="font-size: 0.7rem;">Copied!</span>';
          setTimeout(() => {
            btn.classList.remove('success');
            btn.innerHTML = originalHtml;
          }, 1500);
        });
      }

      /**
       * Triggers the unpublish sequence for a specific protocol resource.
       * @param {string} uri - The neus:// URI to remove.
       * @param {HTMLElement} btn - The button element that triggered the action.
       */
      async function unpublishItem(uri, btn) {
        // Safety Guard
        if (!confirm(\`Are you sure you want to unpublish \${uri}?\nThis will remove it from the manifest pointers.\`)) {
            return;
        }
        try {
          // Network Request
          // Note: Using DELETE method to follow RESTful conventions.
          const response = await fetch('/neus/unpublish', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ uri })
          });
          // 3. UI Feedback
          if (response.ok) {
            // Visual feedback: dim the row before reloading
            const row = btn.closest('.item-row');
            if (row) {
              row.style.opacity = '0.3';
              row.style.pointerEvents = 'none';
            }
            // Reload to show the updated manifest state
            setTimeout(() => location.reload(), 500);
          } else {
            const errorText = await response.text();
            alert('Failed to unpublish: ' + (errorText || 'Unknown error'));
          }
        } catch (err) {
          alert('Network error. Is the Neusnet daemon running?');
          console.error('Unpublish request failed:', err);
        }
      }
      /**
       * Filters the items in the explorer based on the search input.
       */
      function filterItems() {
        const query = document.getElementById('searchInput').value.toLowerCase();
        const rows = document.querySelectorAll('.item-row');

        rows.forEach(row => {
          const name = row.querySelector('.name').innerText.toLowerCase();
          if (name.includes(query)) {
            row.style.display = 'flex';
          } else {
            row.style.display = 'none';
          }
        });
      }
    </script>
</body>
</html>
`;
}