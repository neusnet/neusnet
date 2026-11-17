import { NEUS_VERSION } from "../../core/constants";
import { getStyles } from "./css/styles.css";
import { renderFooter } from "./parts/footer";

export function renderExplorer(
  decodedPath: string,
  items: { name: string, hash?: string, protocolPath?: string, mime_type?: string }[],
  domain: string
): string {
  // Names come from peer manifests under /mirror/ — treat every interpolated value as untrusted.
  const esc = Bun.escapeHTML;

  const breadcrumb = (() => {
    const pathParts = decodedPath.split("/").filter(Boolean);
    let bc = `<a href="/dashboard/" class="bc-link">Dashboard</a>`; // Points back to the dashboard UI
    let current = "/neus"; // The Neusnet gateway base

    // Add "Neusnet Gateway" as the first step after Dashboard
    bc += ` &gt; <a href="${current}/" class="bc-link">Explorer</a>`;
    for (const part of pathParts) {
      const encodedPart = encodeURIComponent(part);
      current += `/${encodedPart}`;
      bc += ` &gt; <a href="${current}/" class="bc-link">${esc(part)}</a>`;
    }
    return bc;
  })();

  return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Neusnet Explorer - ${esc(decodedPath)}</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600&display=swap" rel="stylesheet">
    <style>
        ${getStyles()}
    </style>
</head>
<body class="explorer-page">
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
        const shortHash = item.hash ? `${item.hash.substring(0, 15)}...` : "";

        const encodedName = item.name.split('/').map(seg => encodeURIComponent(seg)).join('/');

        // mime_type is peer-controlled: only branch on it, never interpolate it.
        // Browser-native thumbnails load the original file; add a server-side ?thumb=1 if large images make listings heavy.
        const mime = item.mime_type ?? "";
        const icon = isDir ? "📁"
          : mime.startsWith("image/") ? `<img src="${encodedName}" loading="lazy" class="thumb" alt="">`
          : mime.startsWith("video/") ? `<video src="${encodedName}#t=0.1" preload="metadata" muted class="thumb"></video>`
          : "📄";

        return `
                <div class="item-row">
                    <a href="${encodedName}" class="item-link" ${isDir ? "" : 'target="_blank" rel="noopener noreferrer"'}>
                        <span class="icon">${icon}</span>
                        <span class="name">${esc(name)}</span>
                    </a>
                    <div class="actions">
                        <button class="action-btn" data-copy="${esc(item.protocolPath ?? "")}" onclick="copyText(this.dataset.copy, this)" title="Copy Protocol Path: ${esc(item.protocolPath ?? "")}">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                        </button>
                        ${isDir ? "" : `
                        <button class="action-btn" data-copy="${esc(item.hash ?? "")}" onclick="copyText(this.dataset.copy, this)" title="Copy Hash: ${esc(item.hash ?? "")}">
                            <span class="short-hash">${esc(shortHash)}</span>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                        </button>`}
                        <a href="${encodedName}${isDir ? '?download=1' : ''}" download="${esc(name)}${isDir ? '.tar' : ''}" class="download-btn" title="Download">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2-2H5a2 2 0 0 1-2-2v4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                        </a>
                    </div>
                </div>`;
      }).join("")}
        </div>
        ${renderFooter(`Node ID: ${esc(domain)} &bull; Neusnet v${NEUS_VERSION}`, true)}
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

      // Seek past fade-in intros so thumbnails aren't a black first frame.
      document.querySelectorAll('video.thumb').forEach(v => {
        const seek = () => { v.currentTime = Math.min(v.duration * 0.1, 5); };
        if (v.readyState >= 1) seek(); // metadata already loaded (cache hit)
        else v.addEventListener('loadedmetadata', seek, { once: true });
      });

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
