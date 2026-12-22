// Unit tests for shellCommands.ts: the lines the shell spec (2c.2) never
// enters because the page gets them wrong, and the commands it builds from
// the model, each doing what its kind says.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isAlive, runLine } from './shellRun.ts';
import { isGated, shellCommands } from './shellCommands.ts';
import { SHELL_TREE as T, show } from './shellTestKit.mjs';

const expectGated = (cwd, lines, gated, why, deletedFile = null) => {
  for (const line of lines) {
    assert.equal(isGated(T, cwd, line, deletedFile), gated, `isGated(SHELL_TREE, ${show(cwd)}, ${show(line)}) should be ${gated}: ${why}`);
  }
};

describe('isGated', () => {
  it('B14: in a deleted working folder only pwd and cd root', () => {
    expectGated('root/gone', ['pwd', 'cd root'], false, 'they work in a dead working folder');
    expectGated('root/gone', ['ls', 'touch a.c', 'mkdir d', 'rm top.c', 'cd ..', ''], true, 'the page acts on the nearest existing folder');
  });
  it('B23: verbs recognised by their first letters, names after odd spaces', () => {
    expectGated('root', ['mkdir', 'touch', 'rm', 'cd', 'touchy', 'lsfoo', 'ls work', 'rmdir work', 'cdx', 'mkdir  d', 'touch  a.c', 'rm  top.c', 'cd  work'], true, 'the page takes them literally');
    expectGated('root', ['ls', 'pwd', 'clear', 'foo', 'cat hello.c', 'CD work', 'pwd x', 'clear x', '', '   ', 'ls   '], false, 'the page and the model agree');
  });
  it('B28: a command after a leading space does nothing on the page', () => {
    expectGated('root', [' ls', '  pwd', ' mkdir sp', ' clear'], true, 'the model trims the line, the page does not');
    expectGated('root', [' foo', '   '], false, 'nothing happens either way');
  });
  it('B24 and B17: names that break the tree', () => {
    expectGated('root', ['mkdir a/b', 'mkdir root', 'touch root', 'touch a.c root', 'mkdir constructor', 'touch 12'], true, 'such names break the tree');
    expectGated('root/work', ['mkdir root', 'touch root'], false, '`root` breaks the tree only in root');
    expectGated('root', ["touch a/b"], false, 'touch refuses a `/` with its own message');
  });
  it('B22: rm only through folders that exist, never `..`', () => {
    expectGated('root', ['rm nope/top.c', 'rm top.c/x', 'rm /top.c', 'rm work//hello.c', 'rm ./top.c', 'rm root/top.c'], true, 'the page skips the missing part and removes another file');
    expectGated('root/work', ['rm ../hello.c', 'rm ..'], true, 'the page skips `..`');
    expectGated('root', ['rm work/hello.c', 'rm work/sub/deep.c', 'rm nope.c', 'rm work/nope.c', 'rm my file.c', 'rm work', 'rm my dir/inner.c'], false, 'the page finds exactly the path named');
  });
  it('B26 and B22: no cd with empty parts, nor to a missing path that leads the page to a file', () => {
    expectGated('root', ['cd work/', 'cd //work', 'cd /', 'cd work//sub', 'cd nope/top.c', 'cd ../top.c', 'cd hello.c/x'], true, 'the page keeps the slashes, or skips a missing part and finds a file');
    expectGated('root/work', ['cd ..', 'cd root', 'cd sub', 'cd nope', 'cd hello.c', 'cd sub/deep.c', 'cd sub/nope', 'cd ../work', 'cd ../lists', 'cd nope/sub'], false, 'the page and the model agree');
  });
  it('B14: the deleted open file is not made again before another file is opened', () => {
    expectGated('root', ['touch top.c', 'touch a.c top.c', 'mkdir top.c'], true, 'the path is still selected', 'root/top.c');
    expectGated('root/work', ['touch top.c'], false, 'another folder', 'root/top.c');
  });
});

describe('shellCommands', () => {
  const cases = [
    ['root', 'root/top.c'],
    ['root/work', 'root/work/sub/deep.c'],
    ['root/empty', null],
  ];
  for (const [cwd, open] of cases) {
    it(`in ${cwd} every line is allowed and does what its kind says`, () => {
      const commands = shellCommands(T, cwd, open, null);
      for (const [kind, lines] of Object.entries(commands)) {
        for (const line of lines) {
          const where = `${kind} ${show(line)} in ${cwd}`;
          assert.equal(isGated(T, cwd, line, null), false, `${where} should not be gated`);
          const r = runLine(T, cwd, line);
          const changed = r.tree !== T;
          const expectations = {
            mkdir: () => changed && r.output === '',
            mkdirTaken: () => !changed && r.output.startsWith('failed'),
            touch: () => changed && r.output === '',
            touchTwo: () => changed && r.output === '',
            touchTaken: () => !changed && r.output === '',
            touchSlash: () => !changed && r.output.startsWith('Unable to create file'),
            touchFilled: () => !changed && r.output === '',
            rm: () => r.removed !== null && !line.slice(3).includes('/'),
            rmInFolder: () => r.removed !== null && line.slice(3).includes('/'),
            rmOpenFile: () => r.removed === open,
            rmFolder: () => r.removed === null && r.output.endsWith('is not a file\n'),
            rmMissing: () => r.removed === null && r.output.endsWith('is not a file\n'),
            cd: () => r.cwd.startsWith(`${cwd}/`) && isAlive(T, r.cwd),
            cdDeep: () => r.cwd.split('/').length > 2 && isAlive(T, r.cwd),
            cdUp: () => (cwd === 'root' ? r.cwd === cwd : r.cwd !== cwd) && r.output === '',
            cdRoot: () => r.cwd === 'root',
            cdFile: () => r.output.endsWith('Not a directory\n'),
            cdMissing: () => r.output.endsWith('No such file or directory\n'),
            ls: () => r.output.endsWith('\n'),
            pwd: () => r.output === `/${cwd}\n`,
            clear: () => r.clears,
            unknown: () => !changed && r.output === '' && r.cwd === cwd,
            blank: () => !changed && r.output === '' && r.cwd === cwd,
          };
          assert.ok(expectations[kind](), `${where} should do what ${kind} says; got ${show(r)}`);
        }
      }
      assert.ok(commands.mkdir.length > 0 && commands.ls.length === 1, `in ${cwd} there should be names to make and ls; got ${show(commands)}`);
    });
  }
  it('in a deleted working folder only pwd and cd root', () => {
    const lines = Object.values(shellCommands(T, 'root/gone', null, null)).flat();
    assert.deepEqual(lines.sort(), ['cd root', 'pwd'], `got ${show(lines)}`);
  });
});
