import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIME_TYPES = {
  '.avif': 'image/avif',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.tar': 'application/x-tar',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const STATUS_TEXT = {
  400: 'Bad Request',
  403: 'Forbidden',
  404: 'Not Found',
};

export function mimeTypeFor(filePath) {
  return MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * Resolves a request URL against the built client directory, matching client/nginx.conf:
 * missing paths under /assets/ return 404, while SPA routes fall back to index.html.
 */
export function resolveAsset(rootDir, rawUrl) {
  let pathname;
  try {
    pathname = decodeURIComponent((rawUrl ?? '/').split('?')[0]);
  } catch {
    return { status: 400 };
  }
  if (pathname.includes('\0')) {
    return { status: 400 };
  }
  const root = resolve(rootDir);
  const rootPrefix = root.endsWith(sep) ? root : `${root}${sep}`;
  const candidate = resolve(root, `.${pathname.startsWith('/') ? pathname : `/${pathname}`}`);
  if (candidate !== root && !candidate.startsWith(rootPrefix)) {
    return { status: 403 };
  }
  if (existsSync(candidate) && statSync(candidate).isFile()) {
    return { status: 200, filePath: candidate };
  }
  const assetsDir = join(root, 'assets');
  if (candidate === assetsDir || candidate.startsWith(`${assetsDir}${sep}`)) {
    return { status: 404 };
  }
  const index = join(root, 'index.html');
  return existsSync(index) ? { status: 200, filePath: index } : { status: 404 };
}

export function startStaticServer(rootDir, port = 4173) {
  const server = createServer((req, res) => {
    const resolved = resolveAsset(rootDir, req.url);
    if (resolved.status !== 200) {
      res.writeHead(resolved.status, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(STATUS_TEXT[resolved.status] ?? 'Error');
      return;
    }
    res.writeHead(200, { 'Content-Type': mimeTypeFor(resolved.filePath) });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = createReadStream(resolved.filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end('Internal Server Error');
    });
    stream.pipe(res);
  });
  return new Promise((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolvePromise(server));
  });
}

async function loadChromium() {
  try {
    return (await import('playwright-core')).chromium;
  } catch {
    return (await import('@playwright/test')).chromium;
  }
}

async function main() {
  const buildDir = process.env.CLIENT_BUILD_DIR ?? '/app/client/build';
  const httpPort = Number(process.env.CLIENT_PORT ?? 4173);
  const wsPort = Number(process.env.PW_PORT ?? 3000);
  if (!existsSync(join(buildDir, 'index.html'))) {
    throw new Error(`Missing built client at ${buildDir}/index.html`);
  }

  const httpServer = await startStaticServer(buildDir, httpPort);
  const chromium = await loadChromium();
  const wsPath = randomUUID();
  const browserServer = await chromium.launchServer({
    host: '0.0.0.0',
    port: wsPort,
    wsPath,
    headless: true,
  });

  const shutdown = async () => {
    await browserServer.close().catch(() => {});
    await new Promise((done) => httpServer.close(() => done()));
    process.exit(0);
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);

  console.log(`SCREENSHOT_SERVER_READY http://127.0.0.1:${httpPort} ${browserServer.wsEndpoint()}`);
}

const isEntryPoint = () => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
};

if (isEntryPoint()) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
