import { execFile } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sessionCacheKey } from './sessionPlugin';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'session-plugin-'));
});

afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

const write = (name: string, text: string) => {
  const path = join(folder, name);
  writeFileSync(path, text);
  return path;
};

describe('sessionCacheKey', () => {
  const ID = '/src/list.c?session';

  it("changes with the instrumenter's bytes", () => {
    const old = sessionCacheKey(ID, write('instrumenter.wasm', 'old'));
    const rebuilt = sessionCacheKey(ID, write('instrumenter.wasm', 'new'));
    expect(old, `${ID}, instrumenter "old": a key`).toEqual(expect.stringMatching(/./));
    expect(rebuilt, `${ID}, instrumenter "new": a key`).toEqual(expect.stringMatching(/./));
    expect(rebuilt, `${ID}, same path, "old" then "new": the key should change`).not.toBe(old);
  });

  it('stays the same for the same bytes, whatever the path', () => {
    expect(
      sessionCacheKey(ID, write('copy.wasm', 'old')),
      `${ID}, two instrumenters that both hold "old": the keys should match`
    ).toBe(sessionCacheKey(ID, write('instrumenter.wasm', 'old')));
  });

  it('turns caching off when there is no instrumenter', () => {
    expect(
      sessionCacheKey(ID, join(folder, 'missing.wasm')),
      `${ID}, missing instrumenter: false, so an old result can't hide the compile error`
    ).toBe(false);
  });

  it.each(['/src/x.ts', '/src/x.c', '/src/x.c?raw', '/src/x.ts?session', '/src/x.c?session&raw'])(
    'adds nothing for %s',
    (id) => {
      const present = write('instrumenter.wasm', 'old');
      expect(sessionCacheKey(id, present), `${id}, instrumenter present: null`).toBeNull();
      expect(
        sessionCacheKey(id, join(folder, 'missing.wasm')),
        `${id}, instrumenter missing: null`
      ).toBeNull();
    }
  );
});

// Runs Vitest itself on a copy of the plugin, so the real instrumenter, which other tests are
// reading, stays as it is. The stand-in compiler gives the instrumenter's text and a count.
describe("sessionPlugin in Vitest's cache", () => {
  const COMPILER = `
    import { appendFileSync, readFileSync } from 'node:fs';
    const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
    export const compileSession = async () => {
      appendFileSync(new URL('./compiles', import.meta.url), '.');
      const text = read('./generated/instrumenter.wasm') + ' #' + read('./compiles').length;
      return { ok: true, wasm: new TextEncoder().encode(text) };
    };`;
  const CONFIG = `
    import { sessionPlugin } from './sessionPlugin';
    export default {
      plugins: [sessionPlugin()],
      test: { globals: true, fsModuleCache: true, fsModuleCachePath: './cache' },
    };`;
  const TEST = `
    import { writeFileSync } from 'node:fs';
    import wasm from './list.c?session';
    test('saves what it imported', () => writeFileSync('./imported', wasm));`;

  const importedWith = async (instrumenter: string) => {
    write('generated/instrumenter.wasm', instrumenter);
    rmSync(join(folder, 'imported'), { force: true });
    const vitest = here('../../../../node_modules/vitest/vitest.mjs');
    // The default reporters would add these runs to the job summary on GitHub.
    const options = ['run', '--root', folder, '--reporter=dot'];
    await promisify(execFile)(process.execPath, [vitest, ...options], { cwd: folder });
    return readFileSync(join(folder, 'imported'), 'utf8');
  };

  it('compiles C again only after the instrumenter changes', async () => {
    mkdirSync(join(folder, 'generated'));
    copyFileSync(here('./sessionPlugin.ts'), join(folder, 'sessionPlugin.ts'));
    write('instrumenter.ts', COMPILER);
    write('vitest.config.ts', CONFIG);
    write('list.test.ts', TEST);
    write('list.c', 'int x;');

    expect(await importedWith('old'), 'first run, instrumenter "old": compiled').toBe('old #1');
    expect(
      await importedWith('old'),
      'second run, same instrumenter: the first result, from the cache'
    ).toBe('old #1');
    expect(
      await importedWith('new'),
      'third run, instrumenter now "new": compiled again, not the stale "old #1"'
    ).toBe('new #2');
  });
});
