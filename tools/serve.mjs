// Small static server for local play and tests. Usage: npm start [-- port] [-- --lan]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
};

export function createStaticServer(root) {
  const base = resolve(root);
  return createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      const file = resolve(base, `.${path.endsWith('/') ? `${path}index.html` : path}`);
      if (!file.startsWith(base + sep)) throw new Error('outside root');
      const body = await readFile(file);
      response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
      response.end(body);
    } catch {
      response.writeHead(404, { 'Content-Type': 'text/plain' });
      response.end('Not found');
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.argv.find((arg) => /^\d+$/.test(arg))) || 8080;
  const host = process.argv.includes('--lan') ? '0.0.0.0' : 'localhost';
  createStaticServer(fileURLToPath(new URL('..', import.meta.url)))
    .on('error', (error) => {
      console.error(error.code === 'EADDRINUSE' ? `Port ${port} is busy. Try: npm start -- ${port + 1}` : error.message);
      process.exit(1);
    })
    .listen(port, host, () => console.log(`http://localhost:${port}`));
}
