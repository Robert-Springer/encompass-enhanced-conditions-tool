// Standalone DEV server. Serves the UI and proxies Developer Connect calls with a server-held password-grant token,
// so the browser never sees credentials or tokens. GET-only unless ENCOMPASS_ALLOW_WRITES=1 (do not set without approval).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { getPasswordGrantToken, devInstanceId } from './src/auth/passwordGrant.js';

const PORT = Number(process.env.PORT || 8787);
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), 'web');
const ALLOW_WRITES = process.env.ENCOMPASS_ALLOW_WRITES === '1';
const ALLOWED_PREFIX = '/encompass/v3/settings/loan/conditions/';
let tok = null, tokAt = 0;
const token = async () => { if (!tok || Date.now() - tokAt > 10 * 60 * 1000) { tok = (await getPasswordGrantToken()).accessToken; tokAt = Date.now(); } return tok; };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === '/config') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ instanceId: devInstanceId(), allowWrites: ALLOW_WRITES })); }
    if (url.pathname.startsWith('/proxy/')) {
      const apiPath = url.pathname.slice('/proxy'.length);
      if (!apiPath.startsWith(ALLOWED_PREFIX)) { res.writeHead(403); return res.end('{"message":"path not allowed by dev proxy"}'); }
      if (req.method !== 'GET' && !(ALLOW_WRITES && req.method === 'PATCH')) { res.writeHead(405, { 'Content-Type': 'application/json' }); return res.end('{"message":"writes disabled on dev proxy"}'); }
      if (url.searchParams.get('action') === 'Remove') { res.writeHead(403); return res.end('{"message":"Remove is never allowed"}'); }
      const body = req.method === 'GET' ? undefined : await new Promise((r) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => r(b)); });
      const up = await fetch(`https://api.elliemae.com${apiPath}${url.search}`, { method: req.method, body, headers: { Authorization: `Bearer ${await token()}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) } });
      const out = { 'Content-Type': up.headers.get('content-type') || 'application/json' };
      for (const h of ['x-total-count', 'location', 'x-correlation-id']) if (up.headers.get(h)) out[h] = up.headers.get(h);
      res.writeHead(up.status, out); return res.end(Buffer.from(await up.arrayBuffer()));
    }
    const f = path.join(ROOT, path.normalize(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  } catch (e) { res.writeHead(500); res.end(JSON.stringify({ message: e.message })); }
}).listen(PORT, '127.0.0.1', () => console.log(`Dev server on http://127.0.0.1:${PORT} (instance ${devInstanceId()}, writes ${ALLOW_WRITES ? 'ENABLED' : 'disabled'})`));
