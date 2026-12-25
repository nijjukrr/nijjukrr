import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.dirname(__dirname);
const port = Number(process.env.PORT || 4173);

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>GitHub Profile Cards Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px 16px 64px;
      font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: #0d1117;
      color: #e6edf3;
    }
    body.light {
      background: #ffffff;
      color: #1f2328;
    }
    .toolbar {
      max-width: 896px;
      margin: 0 auto 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      border-radius: 10px;
      border: 1px solid #30363d;
      background: #161b22;
    }
    body.light .toolbar {
      border-color: #d0d7de;
      background: #f6f8fa;
    }
    button {
      border: 1px solid #30363d;
      background: #21262d;
      color: inherit;
      padding: 7px 14px;
      border-radius: 6px;
      font-weight: 600;
      cursor: pointer;
    }
    body.light button {
      border-color: #d0d7de;
      background: #ffffff;
    }
    button.active {
      background: #e1141a;
      border-color: #e1141a;
      color: #ffffff;
    }
    .readme-shell {
      max-width: 896px;
      margin: 0 auto;
      padding: 24px;
      border: 1px solid #30363d;
      border-radius: 6px;
      background: #0d1117;
    }
    body.light .readme-shell {
      border-color: #d0d7de;
      background: #ffffff;
    }
    .readme-header {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      color: #8b949e;
      margin-bottom: 16px;
      padding-bottom: 12px;
      border-bottom: 1px solid #21262d;
    }
    body.light .readme-header {
      color: #656d76;
      border-bottom-color: #d8dee4;
    }
    .stack {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .row-2 {
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }
    .row-2 img {
      width: 49.2%;
      height: auto;
      display: block;
    }
    .row-4 {
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }
    .row-4 img {
      width: 23.8%;
      height: auto;
      display: block;
    }
    .full {
      width: 100%;
      height: auto;
      display: block;
    }
  </style>
</head>
<body class="dark">
  <div class="toolbar">
    <div><strong>Profile Cards Preview</strong> · GitHub README width (896px)</div>
    <div style="display:flex; gap:8px;">
      <button id="btn-dark" class="active">Dark mode</button>
      <button id="btn-light">Light mode</button>
    </div>
  </div>
  <main class="readme-shell">
    <div class="readme-header">README.md</div>
    <div class="stack" id="cards"></div>
  </main>
  <script>
    let mode = 'dark';
    const root = document.getElementById('cards');
    const render = () => {
      document.body.className = mode;
      document.getElementById('btn-dark').className = mode === 'dark' ? 'active' : '';
      document.getElementById('btn-light').className = mode === 'light' ? 'active' : '';
      const src = (name) => \`./profile/cards/\${name}-\${mode}.svg?t=\${Date.now()}\`;
      root.innerHTML = \`
        <img class="full" src="\${src('header')}" alt="Header" />
        <img class="full" src="\${src('about')}" alt="About" />
        <img class="full" src="\${src('stack')}" alt="Stack" />
        <div class="row-2">
          <img src="\${src('stats')}" alt="Stats" />
          <img src="\${src('languages')}" alt="Languages" />
        </div>
        <img class="full" src="\${src('streak')}" alt="Streak" />
        <img class="full" src="\${src('projects-heading')}" alt="Projects" />
        <div class="row-2">
          <img src="\${src('project-0')}" alt="Project 1" />
          <img src="\${src('project-1')}" alt="Project 2" />
        </div>
        <div class="row-2">
          <img src="\${src('project-2')}" alt="Project 3" />
          <img src="\${src('project-3')}" alt="Project 4" />
        </div>
        <div class="row-2">
          <img src="\${src('project-4')}" alt="Project 5" />
          <img src="\${src('project-5')}" alt="Project 6" />
        </div>
        <img class="full" src="\${src('freelance-heading')}" alt="Freelance" />
        <div class="row-2">
          <img src="\${src('freelance-0')}" alt="Freelance 1" />
          <img src="\${src('freelance-1')}" alt="Freelance 2" />
        </div>
        <div class="row-4">
          <img src="\${src('link-0')}" alt="Link 1" />
          <img src="\${src('link-1')}" alt="Link 2" />
          <img src="\${src('link-2')}" alt="Link 3" />
          <img src="\${src('link-3')}" alt="Link 4" />
        </div>
        <img class="full" src="\${src('footer')}" alt="Footer" />
      \`;
    };
    document.getElementById('btn-dark').onclick = () => { mode = 'dark'; render(); };
    document.getElementById('btn-light').onclick = () => { mode = 'light'; render(); };
    render();
  </script>
</body>
</html>`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
};

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/' || urlPath === '/preview.html') {
    res.writeHead(200, { 'Content-Type': MIME['.html'] });
    res.end(html);
    return;
  }
  const safePath = path.normalize(path.join(rootDir, urlPath));
  if (!safePath.startsWith(rootDir)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  try {
    const data = await fs.readFile(safePath);
    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Preview server running at http://localhost:${port}`);
});
