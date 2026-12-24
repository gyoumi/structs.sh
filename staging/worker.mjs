// Cloudflare serves the built client itself and only calls this Worker for
// requests that match no file. That covers the compiler, which is stored as
// .br copies because the originals are over the 25 MiB file limit.

const TYPES = { wasm: 'application/wasm', tar: 'application/x-tar' };

// Cloudflare doesn't apply _headers to responses that come from a Worker.
function reply(body, { status, headers, ...rest }) {
  const all = new Headers(headers);
  all.set('X-Robots-Tag', 'noindex');
  return new Response(body, { status, headers: all, ...rest });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/assets/')) {
      const page = await env.ASSETS.fetch(request);
      return reply(page.body, page);
    }

    url.pathname += '.br';
    const copy = await env.ASSETS.fetch(new Request(url, request));
    // The asset server answers a missing file with index.html and status 200.
    if (copy.headers.get('Content-Type')?.startsWith('text/html')) {
      return reply('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }

    const headers = new Headers(copy.headers);
    const extension = url.pathname.split('.').at(-2);
    headers.set('Content-Type', TYPES[extension] ?? 'application/octet-stream');
    headers.set('Content-Encoding', 'br');
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    // The body is already compressed, so the runtime must not do it again.
    return reply(copy.body, { status: copy.status, headers, encodeBody: 'manual' });
  },
};
