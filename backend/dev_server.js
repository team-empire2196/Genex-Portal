// Local dev server: serves the site (repo root) and speaks the same protocol as the Apps Script on /api.
const http = require('http'), fs = require('fs'), path = require('path'), load = require('./fake_google');
const root = path.join(__dirname, '..'), port = +(process.env.PORT || 8080);
const gs = load({ adminKey: process.env.ADMIN_KEY || 'test-admin-key', tlKey: process.env.TL_KEY });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer((req, res) => {
  if (req.url.startsWith('/api')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    let b = ''; req.on('data', d => b += d); req.on('end', () => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(gs.post(null, b || '{}'))); }); return;
  }
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || /\/(backend|scripts|input|\.git)\//.test(p) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('not found'); }
  res.setHeader('Content-Type', types[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(res);
}).listen(port, () => console.log('dev server on http://localhost:' + port));
