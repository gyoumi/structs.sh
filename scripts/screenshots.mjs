#!/usr/bin/env node
/**
 * Runs or updates the Playwright screenshot baselines inside the pinned linux/amd64
 * Playwright Docker image so font rendering and SVG layout match CI on every OS.
 *
 * Usage:
 *   pnpm run e2e:screenshots
 *   pnpm run e2e:screenshots:update
 *   node scripts/screenshots.mjs [--update] [--skip-build] [<playwright args>]
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCKER_PLATFORM = 'linux/amd64';
const READY_MARKER = 'SCREENSHOT_SERVER_READY';
const READY_TIMEOUT_MS = 60_000;
const POLL_MS = 250;

export function parseArgs(argv) {
  let update = false;
  let skipBuild = false;
  const passThrough = [];
  for (const arg of argv) {
    if (arg === '--') continue;
    if (arg === '--update' || arg === '-u') {
      update = true;
    } else if (arg === '--skip-build') {
      skipBuild = true;
    } else {
      passThrough.push(arg);
    }
  }
  return { update, skipBuild, passThrough };
}

export function imageTag(playwrightVersion) {
  return `structs-screenshots-pw:${playwrightVersion}`;
}

export function parseMappedPort(dockerPortOutput) {
  const match = /:(\d+)\s*$/m.exec(dockerPortOutput.trim());
  if (!match) {
    throw new Error(`Could not read mapped host port from \`docker port\`: ${JSON.stringify(dockerPortOutput)}`);
  }
  return Number(match[1]);
}

export function parseReadyWsPath(logs) {
  const line = logs.split(/\r?\n/).find((entry) => entry.includes(READY_MARKER));
  if (!line) return null;
  const match = /ws:\/\/[^/\s]+(\/\S+)/.exec(line);
  if (!match) {
    throw new Error(`Could not read Playwright WebSocket path from ready line: ${JSON.stringify(line)}`);
  }
  return match[1];
}

export function readPlaywrightVersion(repoRoot) {
  const pkgPath = createRequire(join(repoRoot, 'package.json')).resolve('@playwright/test/package.json');
  const { version } = JSON.parse(readFileSync(pkgPath, 'utf8'));
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+/.test(version)) {
    throw new Error(`Unexpected @playwright/test version in ${pkgPath}: ${JSON.stringify(version)}`);
  }
  return version;
}

export function buildPlaywrightArgs({ update, passThrough }) {
  return ['test', '-c', 'e2e/screenshots.config.ts', ...(update ? ['--update-snapshots'] : []), ...passThrough];
}

function runSyncOrThrow(command, args, options, label) {
  const result = spawnSync(command, args, options);
  if (result.error) {
    throw new Error(`${label} failed to start (${command}): ${result.error.message}`);
  }
  return result.status ?? 1;
}

function assertDockerRunning() {
  const probe = spawnSync('docker', ['info', '--format', '{{.ServerVersion}}'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) {
    const detail = (probe.error?.message || probe.stderr || probe.stdout || '').trim();
    throw new Error(
      'Docker is required so screenshot baselines render with the exact Linux fonts used in CI. ' +
        `Start Docker Desktop (or the Docker daemon) and re-run.\n${detail}`,
    );
  }
}

function ensureClientBuild(repoRoot, skipBuild) {
  const buildDir = join(repoRoot, 'client', 'build');
  if (!skipBuild) {
    const wasmFiles = [
      join(repoRoot, 'client', 'src', 'Services', 'debugger', 'wasm', 'generated', 'instrumenter.wasm'),
      join(repoRoot, 'client', 'src', 'Services', 'crumbs', 'generated', 'crumbs.wasm'),
    ];
    const missingWasm = wasmFiles.filter((file) => !existsSync(file));
    if (missingWasm.length > 0) {
      throw new Error(`Missing generated wasm (${missingWasm.join(', ')}). Run \`pnpm run wasm\` first.`);
    }
    const status =
      process.platform === 'win32'
        ? runSyncOrThrow('cmd.exe', ['/d', '/s', '/c', 'pnpm --dir client run build'], { cwd: repoRoot, stdio: 'inherit' }, 'Client build')
        : runSyncOrThrow('pnpm', ['--dir', 'client', 'run', 'build'], { cwd: repoRoot, stdio: 'inherit' }, 'Client build');
    if (status !== 0) return { buildDir, status };
  }
  if (!existsSync(join(buildDir, 'index.html'))) {
    throw new Error(`Missing built client at ${buildDir}/index.html. Run without --skip-build first.`);
  }
  return { buildDir, status: 0 };
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function waitForContainerReady(containerId) {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const logs = spawnSync('docker', ['logs', containerId], { encoding: 'utf8' });
    const combined = `${logs.stdout ?? ''}\n${logs.stderr ?? ''}`;
    const wsPath = parseReadyWsPath(combined);
    if (wsPath) return wsPath;
    const state = spawnSync('docker', ['inspect', '-f', '{{.State.Running}}', containerId], { encoding: 'utf8' });
    if (state.status !== 0 || state.stdout.trim() !== 'true') {
      throw new Error(`Screenshot Docker container exited before becoming ready:\n${combined.trim()}`);
    }
    await sleep(POLL_MS);
  }
  const logs = spawnSync('docker', ['logs', containerId], { encoding: 'utf8' });
  throw new Error(
    `Timed out waiting ${READY_TIMEOUT_MS}ms for screenshot Docker container:\n${(logs.stdout ?? '') + (logs.stderr ?? '')}`,
  );
}

function runChildAsync(command, args, options) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, options);
    const forward = (signal) => {
      if (!child.killed) child.kill(signal);
    };
    process.on('SIGINT', forward);
    process.on('SIGTERM', forward);
    child.once('error', (error) => {
      process.off('SIGINT', forward);
      process.off('SIGTERM', forward);
      reject(error);
    });
    child.once('close', (code, signal) => {
      process.off('SIGINT', forward);
      process.off('SIGTERM', forward);
      if (signal) resolvePromise(signal === 'SIGINT' ? 130 : 143);
      else resolvePromise(code ?? 1);
    });
  });
}

async function main(argv) {
  const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const options = parseArgs(argv);

  assertDockerRunning();
  const playwrightVersion = readPlaywrightVersion(repoRoot);
  const { buildDir, status: buildClientStatus } = ensureClientBuild(repoRoot, options.skipBuild);
  if (buildClientStatus !== 0) return buildClientStatus;
  const tag = imageTag(playwrightVersion);
  const dockerDir = join(repoRoot, 'e2e', 'screenshots', 'docker');

  console.log(`Building screenshot container ${tag} (${DOCKER_PLATFORM}, Playwright ${playwrightVersion})...`);
  const buildStatus = runSyncOrThrow(
    'docker',
    ['build', '--platform', DOCKER_PLATFORM, '--build-arg', `PLAYWRIGHT_VERSION=${playwrightVersion}`, '-t', tag, dockerDir],
    { cwd: repoRoot, stdio: 'inherit' },
    'Docker build',
  );
  if (buildStatus !== 0) return buildStatus;

  // Omit --rm so startup crash logs remain readable before finally removes the container.
  const containerId = execFileSync(
    'docker',
    [
      'run', '-d', '--init', '--ipc=host', '--platform', DOCKER_PLATFORM,
      '-p', '127.0.0.1:0:3000', '-v', `${buildDir}:/app/client/build:ro`, tag,
    ],
    { cwd: repoRoot, encoding: 'utf8' },
  ).trim();

  let stopped = false;
  const stopContainer = () => {
    if (stopped) return;
    stopped = true;
    spawnSync('docker', ['rm', '-f', containerId], { stdio: 'ignore' });
  };

  try {
    const wsPath = await waitForContainerReady(containerId);
    const portOutput = execFileSync('docker', ['port', containerId, '3000/tcp'], { encoding: 'utf8' });
    const hostPort = parseMappedPort(portOutput);
    const playwrightCli = createRequire(join(repoRoot, 'package.json')).resolve('@playwright/test/cli');
    return await runChildAsync(process.execPath, [playwrightCli, ...buildPlaywrightArgs(options)], {
      cwd: repoRoot,
      stdio: 'inherit',
      env: {
        ...process.env,
        PW_SCREENSHOT_WS_ENDPOINT: `ws://127.0.0.1:${hostPort}${wsPath}`,
        E2E_BASE_URL: 'http://127.0.0.1:4173',
      },
    });
  } finally {
    stopContainer();
  }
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
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
