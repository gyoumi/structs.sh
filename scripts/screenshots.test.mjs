import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { mimeTypeFor, resolveAsset } from '../e2e/screenshots/docker/container-server.mjs';
import { buildPlaywrightArgs, imageTag, parseArgs, parseMappedPort, parseReadyWsPath } from './screenshots.mjs';

test('parseArgs handles update, skip-build, pnpm double-dash, and pass-through arguments', () => {
  assert.deepEqual(parseArgs([]), { update: false, skipBuild: false, passThrough: [] });
  assert.deepEqual(parseArgs(['--update', '--skip-build', '--grep', 'heaps']), {
    update: true,
    skipBuild: true,
    passThrough: ['--grep', 'heaps'],
  });
  assert.deepEqual(parseArgs(['--update', '--', '--skip-build', '--project=chromium']), {
    update: true,
    skipBuild: true,
    passThrough: ['--project=chromium'],
  });
});

test('buildPlaywrightArgs adds --update-snapshots only when requested', () => {
  assert.deepEqual(buildPlaywrightArgs({ update: false, passThrough: ['--grep', 'graphs'] }), [
    'test',
    '-c',
    'e2e/screenshots.config.ts',
    '--grep',
    'graphs',
  ]);
  assert.deepEqual(buildPlaywrightArgs({ update: true, passThrough: [] }), [
    'test',
    '-c',
    'e2e/screenshots.config.ts',
    '--update-snapshots',
  ]);
});

test('imageTag, parseMappedPort, and parseReadyWsPath parse Docker output cleanly', () => {
  assert.equal(imageTag('1.65.1'), 'structs-screenshots-pw:1.65.1');
  assert.equal(parseMappedPort('127.0.0.1:54321\n'), 54321);
  assert.equal(parseMappedPort('0.0.0.0:32768\n[::]:32768\n'), 32768);
  assert.throws(() => parseMappedPort('not-a-port'), /mapped host port/);

  assert.equal(parseReadyWsPath('starting...\n'), null);
  assert.equal(
    parseReadyWsPath('boot\nSCREENSHOT_SERVER_READY http://127.0.0.1:4173 ws://0.0.0.0:3000/abc-123\n'),
    '/abc-123',
  );
  assert.throws(() => parseReadyWsPath('SCREENSHOT_SERVER_READY malformed'), /WebSocket path/);
});

test('container-server resolves static assets, SPA fallbacks, missing /assets, and blocks traversal', () => {
  const dir = mkdtempSync(join(tmpdir(), 'structs-screenshots-'));
  try {
    mkdirSync(join(dir, 'assets'), { recursive: true });
    writeFileSync(join(dir, 'index.html'), '<!doctype html>');
    writeFileSync(join(dir, 'assets', 'app.js'), 'console.log(1);');
    writeFileSync(join(dir, 'assets', 'engine.wasm'), 'wasm');

    assert.deepEqual(resolveAsset(dir, '/assets/app.js?v=1'), {
      status: 200,
      filePath: join(dir, 'assets', 'app.js'),
    });
    assert.deepEqual(resolveAsset(dir, '/visualiser/linked-lists/102030'), {
      status: 200,
      filePath: join(dir, 'index.html'),
    });
    assert.deepEqual(resolveAsset(dir, '/assets/missing.js'), { status: 404 });
    assert.deepEqual(resolveAsset(dir, '/foo/../assets/missing.js'), { status: 404 });
    assert.deepEqual(resolveAsset(dir, '/../../etc/passwd'), { status: 403 });
    assert.deepEqual(resolveAsset(dir, '/%00index.html'), { status: 400 });
    assert.deepEqual(resolveAsset(dir, '/%E0%A4%A'), { status: 400 });

    assert.equal(mimeTypeFor('engine.wasm'), 'application/wasm');
    assert.equal(mimeTypeFor('logo.avif'), 'image/avif');
    assert.equal(mimeTypeFor('app.js'), 'application/javascript; charset=utf-8');
    assert.equal(mimeTypeFor('font.woff2'), 'font/woff2');
    assert.equal(mimeTypeFor('unknown.bin'), 'application/octet-stream');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
