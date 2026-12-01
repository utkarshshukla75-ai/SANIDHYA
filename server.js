// A tiny server with no dependencies: serves the app and the two API routes.
// Run: node server.js    (or: docker compose up)
// Optional: set GEMINI_API_KEY for full AI conversation. Without it the app starts in offline mode.
const http = require('http');
const fs = require('fs');
const path = require('path');
const chat = require('./api/chat');
const health = require('./api/health');

const PORT = Number(process.env.PORT) || 3000;
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/screenshot.png': ['screenshot.png', 'image/png'],
  '/README.md': ['README.md', 'text/markdown; charset=utf-8'],
};

function helpers(res) {
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (obj) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(obj)); };
  return res;
}

const server = http.createServer((req, res) => {
  helpers(res);
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/health') return health(req, res);
  if (url.pathname === '/api/chat') {
    let body = '';
    req.on('data', (chunk) => { body += chunk; if (body.length > 6000000) req.destroy(); });   // a voice recording fits easily
    req.on('end', async () => {
      try { req.body = body ? JSON.parse(body) : {}; } catch (e) { req.body = null; }
      try { await chat(req, res); } catch (e) { console.error(e); if (!res.headersSent) res.status(500).json({ error: 'server_error' }); }
    });
    return;
  }
  const f = FILES[url.pathname];
  if (!f) { res.statusCode = 404; return res.end('Not found'); }
  fs.readFile(path.join(__dirname, f[0]), (err, data) => {
    if (err) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('Content-Type', f[1]);
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`Running at http://localhost:${PORT}`);
  const k = String(process.env.GEMINI_API_KEY || '').trim();
  const real = k && !/^(your|<|x{3,}|changeme|placeholder|replace)/i.test(k);
  console.log(real ? 'AI conversation: on (Gemini)' : 'AI key not set: using the built-in offline conversation. Add GEMINI_API_KEY to .env to turn AI on.');
});
