export function getStyles(): string {
  return `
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
            color: var(--text);
            font-family: 'Outfit', sans-serif;
            min-height: 100vh;
            overflow-x: hidden;
        }

        /* Dashboard Page Specific Body */
        body.dashboard-page {
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 0;
            background-image:
                radial-gradient(circle at 20% 20%, rgba(93, 93, 255, 0.05) 0%, transparent 40%),
                radial-gradient(circle at 80% 80%, rgba(200, 50, 255, 0.05) 0%, transparent 40%);
        }

        /* Explorer Page Specific Body */
        body.explorer-page {
            padding: 40px 20px;
            background-image:
                radial-gradient(circle at 20% 20%, rgba(0, 255, 204, 0.05) 0%, transparent 40%),
                radial-gradient(circle at 80% 80%, rgba(0, 204, 255, 0.05) 0%, transparent 40%);
        }

        /* Error Page Specific Body */
        body.error-page {
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 0;
            background-image:
                radial-gradient(circle at 20% 20%, rgba(255, 93, 93, 0.03) 0%, transparent 40%),
                radial-gradient(circle at 80% 80%, rgba(255, 50, 200, 0.03) 0%, transparent 40%);
        }

        .container {
            width: 100%;
            margin: 0 auto;
        }

        .dashboard-page .container {
            max-width: 640px;
            padding: 40px 20px;
            text-align: center;
        }

        .explorer-page .container {
            max-width: 900px;
        }

        .error-page .container {
            max-width: 600px;
            padding: 40px 20px;
            text-align: center;
        }

        /* Typography */
        h1 {
            font-weight: 600;
            margin: 0 0 10px 0;
        }

        .dashboard-page h1 {
            font-size: 3.5rem;
            letter-spacing: -0.05em;
            background: linear-gradient(135deg, #fff 30%, var(--accent) 100%);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            filter: drop-shadow(0 0 15px rgba(255,255,255,0.1));
        }

        .explorer-page h1 {
            font-size: 2.5rem;
            letter-spacing: -0.02em;
        }

        .error-page h1 {
            font-size: 3.5rem;
            margin: 0;
            line-height: 1.2;
            background: linear-gradient(135deg, #fff 30%, var(--accent) 100%);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            filter: drop-shadow(0 0 20px rgba(0, 255, 204, 0.2));
        }

        .error-page h2 {
            font-size: 1.5rem;
            font-weight: 400;
            margin: 20px 0;
            opacity: 0.8;
        }

        .error-page p {
            color: rgba(255, 255, 255, 0.5);
            margin-bottom: 30px;
        }

        .error-page code {
            display: block;
            padding: 16px;
            background: rgba(255, 255, 255, 0.03);
            border: 1px solid var(--border);
            border-radius: 12px;
            font-family: monospace;
            margin: 24px 0;
            font-size: 0.9rem;
            overflow-x: auto;
            color: var(--accent);
        }

        /* Dashboard Components */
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
        .status-badge.error {
            background: rgba(255, 93, 136, 0.1);
            color: #ff5d88;
            border-color: rgba(255, 93, 136, 0.2);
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
            box-shadow: 0 5px 12px rgba(0, 255, 204, 0.15);
            text-transform: uppercase;
            letter-spacing: 0.1em;
            font-size: 0.9rem;
        }
        .btn:hover {
            transform: translateY(-2px);
            box-shadow: 0 8px 20px rgba(0, 255, 204, 0.35);
            filter: brightness(1.1);
        }

        /* Explorer Components */
        header {
            margin-bottom: 40px;
        }
        .breadcrumb {
            color: rgba(255, 255, 255, 0.5);
            font-size: 0.9rem;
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
        .thumb {
            width: 100%;
            height: 100%;
            object-fit: cover;
            border-radius: 8px;
            pointer-events: none;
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

        /* Common Components */
        .miku-quote {
            font-style: italic;
            transition: all 0.4s ease;
            cursor: default;
        }

        .dashboard-page .miku-quote {
            font-size: 0.9rem;
            color: rgba(0, 255, 204, 0.5);
            display: block;
            margin-top: 10px;
            text-shadow: 0 0 10px rgba(0, 255, 204, 0.2);
        }

        .explorer-page .miku-quote,
        .error-page .miku-quote {
            text-transform: none;
            letter-spacing: normal;
            color: rgba(0, 255, 204, 0.4);
            text-shadow: 0 0 10px rgba(0, 255, 204, 0.1);
        }

        .miku-quote:hover {
            color: rgba(0, 255, 204, 0.9);
            text-shadow: 0 0 15px rgba(0, 255, 204, 0.6);
        }

        footer {
            margin-top: 40px;
            font-size: 0.8rem;
            color: rgba(255, 255, 255, 0.7);
        }

        .explorer-page footer,
        .dashboard-page footer,
        .error-page footer {
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 12px;
            text-align: center;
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
    `;
}