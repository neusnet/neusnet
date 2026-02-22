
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
        :root {
            --bg: #0a0a0c;
            --text: #e0e0e6;
            --accent: #5d5dff;
            --accent-glow: rgba(93, 93, 255, 0.3);
            --border: rgba(255, 255, 255, 0.08);
        }
        body {
            margin: 0;
            background-color: var(--bg);
            background-image:
                radial-gradient(circle at 20% 20%, rgba(93, 93, 255, 0.05) 0%, transparent 40%),
                radial-gradient(circle at 80% 80%, rgba(200, 50, 255, 0.05) 0%, transparent 40%);
            color: var(--text);
            font-family: 'Outfit', sans-serif;
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
            text-align: center;
        }
        .container {
            max-width: 500px;
            padding: 40px;
        }
        h1 {
            font-size: 6rem;
            margin: 0;
            background: linear-gradient(135deg, #fff 0%, var(--accent) 100%);
            -webkit-background-clip: text;
            -webkit-text-fill-color: transparent;
            line-height: 1;
        }
        h2 {
            font-size: 1.5rem;
            font-weight: 400;
            margin: 20px 0;
            opacity: 0.8;
        }
        p {
            color: rgba(255, 255, 255, 0.5);
            margin-bottom: 30px;
        }
        code {
            display: block;
            padding: 12px;
            background: rgba(255, 255, 255, 0.05);
            border: 1px solid var(--border);
            border-radius: 8px;
            font-family: monospace;
            margin: 20px 0;
            font-size: 0.9rem;
            overflow-x: auto;
        }
        .btn {
            display: inline-block;
            padding: 12px 32px;
            background: var(--accent);
            color: white;
            text-decoration: none;
            border-radius: 12px;
            font-weight: 600;
            transition: all 0.2s ease;
            box-shadow: 0 10px 20px var(--accent-glow);
        }
        .btn:hover {
            transform: translateY(-2px);
            box-shadow: 0 15px 30px var(--accent-glow);
        }
        footer {
            margin-top: 40px;
            font-size: 0.8rem;
            color: rgba(255, 255, 255, 0.3);
            text-transform: uppercase;
            letter-spacing: 0.1em;
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>404</h1>
        <h2>Resource Not Found</h2>
        <p>The path you are looking for does not exist in the current manifest.</p>
        <code>${path}</code>
        <a href="/" class="btn">Back to Dashboard</a>
        <footer>
            ${domain} &bull; Neusnet v1.0
        </footer>
    </div>
</body>
</html>
    `;
}
