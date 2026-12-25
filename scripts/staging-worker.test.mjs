import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../staging/worker.mjs';

const ORIGIN = 'https://staging.example.com';

// Cloudflare's asset server in single-page-application mode: a missing file
// comes back as index.html with status 200, never as a 404.
function assetServer(files) {
  return {
    ASSETS: {
      fetch: async (request) => {
        const { pathname } = new URL(request.url);
        if (!(pathname in files)) {
          return new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }
        if (request.headers.get('If-None-Match') === '"v1"') {
          return new Response(null, { status: 304, headers: { ETag: '"v1"' } });
        }
        return new Response(files[pathname], {
          headers: { 'Content-Type': 'application/octet-stream', ETag: '"v1"' },
        });
      },
    },
  };
}

const get = (path, files = {}, headers = {}) =>
  worker.fetch(new Request(`${ORIGIN}${path}`, { headers }), assetServer(files));

for (const [name, type] of [
  ['llvm.core-abc123.wasm', 'application/wasm'],
  ['llvm-resources-abc123.tar', 'application/x-tar'],
]) {
  test(`${name} is served from its Brotli copy under its own type`, async () => {
    const response = await get(`/assets/${name}`, { [`/assets/${name}.br`]: 'compressed bytes' });

    assert.equal(response.status, 200, `${name}: the compressed copy exists, so the request should succeed`);
    assert.equal(await response.text(), 'compressed bytes', `${name}: the body should be the .br file, untouched`);
    assert.equal(response.headers.get('Content-Encoding'), 'br', `${name}: the browser must know to decompress it`);
    // WebAssembly.compileStreaming rejects any type but application/wasm.
    assert.equal(response.headers.get('Content-Type'), type, `${name}: wrong Content-Type`);
    assert.match(
      response.headers.get('Cache-Control') ?? '',
      /immutable/,
      `${name}: hashed files should stay in the browser's cache`
    );
  });
}

test('an unchanged compiler file is answered with 304 and no body', async () => {
  const response = await get(
    '/assets/llvm.core-abc123.wasm',
    { '/assets/llvm.core-abc123.wasm.br': 'compressed bytes' },
    { 'If-None-Match': '"v1"' }
  );
  assert.equal(response.status, 304, 'If-None-Match with the current ETag should give 304');
  assert.equal(response.body, null, 'a 304 has no body');
});

test('a file from an older deploy is a 404, not the index page', async () => {
  const response = await get('/assets/index-old.js');
  assert.equal(response.status, 404, '/assets/index-old.js is gone, so it must not return index.html with 200');
  assert.doesNotMatch(
    response.headers.get('Cache-Control') ?? '',
    /immutable/,
    'a missing file must not be cached for good'
  );
});

test('a client route still gets the index page', async () => {
  const response = await get('/visualiser/heaps');
  assert.equal(response.status, 200, '/visualiser/heaps is a client route, so it should load the app');
  assert.match(await response.text(), /doctype html/, '/visualiser/heaps should return index.html');
});

for (const path of ['/visualiser/heaps', '/assets/llvm.core-abc123.wasm', '/assets/index-old.js']) {
  test(`${path} asks search engines not to index it`, async () => {
    const response = await get(path, { '/assets/llvm.core-abc123.wasm.br': 'compressed bytes' });
    assert.equal(response.headers.get('X-Robots-Tag'), 'noindex', `${path}: staging must stay out of search results`);
  });
}
