// Local preview only. Deploy dist/ to a static host for production.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = await realpath(fileURLToPath(new URL('../dist/', import.meta.url)));
const host = '127.0.0.1';
const portOption = process.argv.indexOf('--port');
const port = Number(portOption < 0 ? (process.env.PORT || 5173) : process.argv[portOption + 1]);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('Choose a port from 1 to 65535, e.g. npm run dev -- --port 5174');
  process.exit(1);
}
const types = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'], ['.ttf', 'font/ttf'],
  ['.woff2', 'font/woff2'], ['.png', 'image/png'], ['.jpg', 'image/jpeg'],
  ['.svg', 'image/svg+xml'], ['.webp', 'image/webp'], ['.json', 'application/json'],
  ['.ico', 'image/x-icon'], ['.txt', 'text/plain; charset=utf-8'],
]);
const reply = (res, code, message, headers = {}) =>
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', ...headers }).end(message);
const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return reply(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  } catch {
    return reply(res, 400, 'Invalid URL');
  }
  if (pathname === '/') pathname = '/index.html';
  if (pathname.split('/').some(part => part.startsWith('.')) ||
      pathname.includes(String.fromCharCode(0)) || pathname.includes(String.fromCharCode(92))) {
    return reply(res, 404, 'Not found');
  }
  try {
    const file = await realpath(resolve(root, '.' + pathname));
    const rel = relative(root, file);
    if (isAbsolute(rel) || rel === '..' || rel.startsWith('..' + sep)) return reply(res, 404, 'Not found');
    const details = await stat(file);
    if (!details.isFile()) return reply(res, 404, 'Not found');
    res.writeHead(200, {
      'Content-Type': types.get(extname(file).toLowerCase()) ?? 'application/octet-stream',
      'Content-Length': details.size,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    const stream = createReadStream(file);
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  } catch {
    return reply(res, 404, 'Not found');
  }
});
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE'
    ? 'Port already in use. Try npm run dev -- --port 5174.'
    : error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => console.log('InkFold Studio: http://' + host + ':' + port + '/'));
