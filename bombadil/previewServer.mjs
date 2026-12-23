// The preview server parts of bombadil/run.mjs: a free loopback port, `vite
// preview` started in its own process group, and the wait until it answers.
import { createServer } from 'node:net';
import { spawnGroup } from './processGroup.mjs';

const PREVIEW_TIMEOUT_MS = 30_000;
const PROBE_TIMEOUT_MS = 2_000;
const ANSI_ESCAPE = /\u001b\[[0-9;]*m/g;

export function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** Starts `vite preview` on `port`; `env` replaces the child's environment when given. */
export function startPreview(port, env) {
  const args = ['--dir', 'client', 'run', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'];
  const proc = spawnGroup('pnpm', args, { stdio: ['ignore', 'pipe', 'pipe'], env });
  const expectedUrl = `http://127.0.0.1:${port}`;
  let output = '';
  let isReady = false;
  let markReady;
  const ready = new Promise((resolve) => { markReady = resolve; });
  proc.child.stdout?.on('data', (chunk) => {
    process.stdout.write(chunk);
    if (isReady) return;
    output += chunk.toString('utf8').replace(ANSI_ESCAPE, '');
    if (output.includes(expectedUrl)) { isReady = true; markReady(); }
  });
  proc.child.stderr?.on('data', (chunk) => process.stderr.write(chunk));
  return { ...proc, ready };
}

function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) { resolve(); return; }
    const onAbort = () => { clearTimeout(timer); resolve(); };
    const timer = setTimeout(() => { signal.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function waitForPreview(url, preview, signal) {
  const deadline = Date.now() + PREVIEW_TIMEOUT_MS;
  let previewExit;
  void preview.exited.then((exit) => { previewExit = exit; });

  const readyWait = new AbortController();
  let outcome;
  try {
    outcome = await Promise.race([
      preview.ready.then(() => ({ kind: 'ready' })),
      preview.exited.then((exit) => ({ kind: 'exited', exit })),
      sleep(PREVIEW_TIMEOUT_MS, AbortSignal.any([signal, readyWait.signal])).then(() => ({
        kind: signal.aborted ? 'aborted' : 'timeout',
      })),
    ]);
  } finally {
    readyWait.abort();
  }
  if (outcome.kind === 'aborted') throw new Error('Aborted');
  if (outcome.kind === 'exited') throw new Error(`The preview server exited early (code ${outcome.exit.code ?? 'none'})`);
  if (outcome.kind === 'timeout') throw new Error(`The preview server did not answer ${url} within ${PREVIEW_TIMEOUT_MS / 1000}s`);

  while (!signal.aborted && Date.now() < deadline) {
    if (previewExit) throw new Error(`The preview server exited early (code ${previewExit.code ?? 'none'})`);
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    try {
      const probeSignal = AbortSignal.any([signal, AbortSignal.timeout(Math.min(PROBE_TIMEOUT_MS, remaining))]);
      const response = await fetch(url, { signal: probeSignal });
      if (response.status === 200) return;
    } catch {
      // Not accepting HTTP yet.
    }
    await sleep(Math.min(250, Math.max(0, deadline - Date.now())), signal);
  }
  if (signal.aborted) throw new Error('Aborted');
  throw new Error(`The preview server did not answer ${url} within ${PREVIEW_TIMEOUT_MS / 1000}s`);
}
