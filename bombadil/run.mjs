#!/usr/bin/env node
// Runs a Bombadil spec against the production client build.
//
//   node bombadil/run.mjs --path /visualiser/linked-lists --time-limit 20s
//
// Without --base-url it builds the client (unless --skip-build), serves the
// build with `vite preview` on a free loopback port, runs Bombadil against it
// and stops the preview server it started. `--engine wasm|ts` adds `?engine=`
// to the start URL (the client does not read `engine` yet, so `--engine wasm`
// exercises the current engine until the visualiser rewrite adds the switch).
// It exits with Bombadil's exit code:
// 0 when every property held, 2 on a violation, anything else on an error.
import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { awaitOrCancel, sendStopSignal, spawnGroup, stopGroup } from './processGroup.mjs';
import { VIEWPORTS } from './shared/geometry.ts';

const CHROME_VARIANTS = ['full', 'headless-shell'];
const ENGINES = ['wasm', 'ts'];
const PREVIEW_TIMEOUT_MS = 30_000;
const PROBE_TIMEOUT_MS = 2_000;
const ANSI_ESCAPE = /\u001b\[[0-9;]*m/g;

const NATIVE_BINARIES = {
  'linux-x64': 'bombadil-linux-x64',
  'linux-arm64': 'bombadil-linux-arm64',
  'darwin-arm64': 'bombadil-darwin-arm64',
};

/** Resolves the native Bombadil binary directly so SIGINT reaches it without wrapper processes. */
export function resolveBombadilBinary(platform = process.platform, arch = process.arch) {
  const binary = NATIVE_BINARIES[`${platform}-${arch}`];
  if (!binary) throw new Error(`Unsupported Bombadil platform: ${platform}-${arch}`);
  const fullPath = fileURLToPath(
    new URL(`../node_modules/@antithesishq/bombadil/binaries/${binary}`, import.meta.url),
  );
  if (!existsSync(fullPath)) throw new Error(`Bombadil binary not found at ${fullPath}`);
  return fullPath;
}

const VALUE_FLAGS = {
  '--path': 'path', '--spec': 'spec', '--time-limit': 'timeLimit', '--viewport': 'viewport',
  '--output': 'output', '--base-url': 'baseUrl', '--allow-path': 'allowPaths',
  '--allow-url': 'allowUrls', '--port': 'port', '--chrome-variant': 'chromeVariant',
  '--engine': 'engine',
};

const SWITCH_FLAGS = {
  '--no-sandbox': ['noSandbox', true],
  '--skip-build': ['skipBuild', true],
  '--no-exit-on-violation': ['exitOnViolation', false],
};

/** Parses the runner's command line (without node and the script path). */
export function parseArgs(argv) {
  const options = {
    path: '/visualiser/linked-lists', spec: 'bombadil/specs/smoke.ts', timeLimit: '20s',
    viewport: 'desktop', exitOnViolation: true, allowPaths: [], allowUrls: [],
    noSandbox: false, skipBuild: false, output: undefined, baseUrl: undefined,
    port: undefined, chromeVariant: undefined, engine: undefined,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (Object.hasOwn(SWITCH_FLAGS, flag)) {
      const [key, value] = SWITCH_FLAGS[flag];
      options[key] = value;
      continue;
    }
    if (!Object.hasOwn(VALUE_FLAGS, flag)) throw new Error(`Unknown flag: ${flag}`);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`Missing value for ${flag}`);
    i += 1;
    const key = VALUE_FLAGS[flag];
    if (Array.isArray(options[key])) options[key].push(value);
    else options[key] = parseValue(flag, value);
  }
  return options;
}

function parseValue(flag, value) {
  if (flag === '--viewport' && !Object.hasOwn(VIEWPORTS, value)) {
    throw new Error(`Invalid --viewport "${value}": use ${Object.keys(VIEWPORTS).join(' or ')}`);
  }
  if (flag === '--chrome-variant' && !CHROME_VARIANTS.includes(value)) {
    throw new Error(`Invalid --chrome-variant "${value}": use ${CHROME_VARIANTS.join(' or ')}`);
  }
  if (flag === '--engine' && !ENGINES.includes(value)) {
    throw new Error(`Invalid --engine "${value}": use ${ENGINES.join(' or ')}`);
  }
  if (flag === '--port') {
    const port = Number(value);
    if (!/^\d+$/.test(value) || !Number.isInteger(port) || port <= 0 || port > 65535) {
      throw new Error(`Invalid --port "${value}": use an integer from 1 to 65535`);
    }
    return port;
  }
  return value;
}

const withoutTrailingSlash = (origin) => origin.replace(/\/+$/, '');
const withLeadingSlash = (path) => (path.startsWith('/') ? path : `/${path}`);

/** `urlString` with `?engine=` set when an engine is chosen, else unchanged. */
function withEngineQuery(urlString, engine) {
  if (engine === undefined) return urlString;
  const url = new URL(urlString);
  url.searchParams.set('engine', engine);
  return url.href;
}

/** The arguments to `bombadil` for these options, testing against `origin`. */
export function buildBombadilArgs(options, origin) {
  const { width, height } = VIEWPORTS[options.viewport];
  const base = withoutTrailingSlash(origin);
  const args = ['browser', 'test', '--headless'];
  args.push('--width', String(width), '--height', String(height));
  args.push('--time-limit', options.timeLimit);
  if (options.exitOnViolation) args.push('--exit-on-violation');
  if (options.output !== undefined) {
    args.push('--output-path', options.output, '--output-path-overwrite');
  }
  if (options.noSandbox) args.push('--no-sandbox');
  if (options.chromeVariant !== undefined) args.push('--chrome-variant', options.chromeVariant);
  // `--allow-path` entries expand literally; when `--engine` appends `?engine=`,
  // pass a trailing `*` (e.g. `/visualiser/linked-lists*`) so the pattern matches.
  for (const allowPath of options.allowPaths) {
    args.push('--allow-url', `${base}${withLeadingSlash(allowPath)}`);
  }
  for (const allowUrl of options.allowUrls) args.push('--allow-url', allowUrl);
  args.push(withEngineQuery(`${base}${withLeadingSlash(options.path)}`, options.engine), options.spec);
  return args;
}

/** What a Bombadil exit code means. */
export const classifyExitCode = (code) => (code === 0 ? 'pass' : code === 2 ? 'violation' : 'error');

function freePort() {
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

function startPreview(port) {
  const args = ['--dir', 'client', 'run', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'];
  const proc = spawnGroup('pnpm', args, { stdio: ['ignore', 'pipe', 'pipe'] });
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

async function waitForPreview(url, preview, signal) {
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

export async function main(argv = process.argv.slice(2), { resolveBinary = resolveBombadilBinary } = {}) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(error.message);
    return 1;
  }

  const controller = new AbortController();
  const activeGroups = new Set();
  let cancelledCode;
  const track = (proc) => {
    activeGroups.add(proc);
    return proc;
  };
  const onSignal = (signal) => {
    cancelledCode ??= signal === 'SIGINT' ? 130 : 143;
    controller.abort();
    for (const proc of activeGroups) sendStopSignal(proc);
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  let exitCode = 1;
  try {
    let origin = options.baseUrl;
    let built = true;
    if (origin === undefined && !options.skipBuild) {
      const build = track(spawnGroup('pnpm', ['--dir', 'client', 'run', 'build']));
      const outcome = await awaitOrCancel(build.exited, controller.signal);
      if (outcome.cancelled || cancelledCode !== undefined) { built = false; exitCode = cancelledCode ?? 130; }
      else if (outcome.value.error) throw outcome.value.error;
      else if (outcome.value.code !== 0) { console.error('The client build failed.'); built = false; exitCode = 1; }
    }
    if (origin === undefined && built && cancelledCode === undefined) {
      const port = options.port ?? (await freePort());
      origin = `http://127.0.0.1:${port}`;
      await waitForPreview(`${origin}/`, track(startPreview(port)), controller.signal);
    }

    if (origin !== undefined && cancelledCode === undefined) {
      if (options.output !== undefined) mkdirSync(dirname(options.output), { recursive: true });
      const bombadilBin = resolveBinary();
      const bombadil = track(spawnGroup(bombadilBin, buildBombadilArgs(options, origin), { stopSignal: 'SIGINT' }));
      const outcome = await awaitOrCancel(bombadil.exited, controller.signal);
      if (outcome.cancelled || cancelledCode !== undefined) { exitCode = cancelledCode ?? 130; }
      else if (outcome.value.error) { console.error(`Could not start bombadil: ${outcome.value.error.message}`); exitCode = 1; }
      else {
        console.log(`bombadil: ${classifyExitCode(outcome.value.code)} (exit code ${outcome.value.code ?? 'none'})`);
        exitCode = outcome.value.code ?? 1;
      }
    }
  } catch (error) {
    if (cancelledCode === undefined) { console.error(error instanceof Error ? error.message : error); exitCode = 1; }
  } finally {
    await Promise.all([...activeGroups].map((proc) => stopGroup(proc)));
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
  }
  return cancelledCode ?? exitCode;
}

function invokedDirectly() {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (invokedDirectly()) process.exitCode = await main();
