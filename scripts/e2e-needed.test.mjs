// PRs that cannot affect the app skip the E2E jobs, and the required check `e2e`
// still passes for them. The real shell steps of .github/workflows/e2e.yml are run
// here, because a mistake there could turn that check green without E2E.
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const scriptsDir = fileURLToPath(new URL('.', import.meta.url));
const script = join(scriptsDir, 'e2e-needed.mjs');
const workflowPath = join(scriptsDir, '../.github/workflows/e2e.yml');
const fmt = (value) => JSON.stringify(value);
const requireScript = () => assert.ok(existsSync(script), 'scripts/e2e-needed.mjs does not exist yet');

describe('needsE2e', () => {
  const SKIP = [
    'bombadil/src/spec.ts', 'docs/roadmap.md', 'docs/deep/image.png', '.claude/rules/testing.md',
    '.agents/x/run.mjs', '.vale/a.yml', 'README.md', 'AGENTS.md', 'skills-lock.json', '.vale.ini',
    '.github/workflows/bombadil.yml',
  ];
  const RUN = [
    'client/src/App.tsx', 'e2e/tests/a.spec.ts', 'instrumenter/src/lib.rs', 'game-server/crumbs/src/lib.rs',
    'docker/nginx.conf', 'docker-compose.yml', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml',
    'rust-toolchain.toml', 'scripts/a.mjs', '.github/workflows/e2e.yml', '.github/workflows/bombadil-old.yml',
    'brand-new-folder/a.md', 'client/docs/x.ts', 'docs-old/x.md', '.claude-old/x.md', 'bombadil.ts', 'README.mdx',
    'client/README.md', 'client/skills-lock.json', 'client/.vale.ini', 'client/.github/workflows/bombadil.yml',
  ];
  const cases = [
    ...SKIP.map((path) => [[path], false]), [SKIP, false],
    ...RUN.map((path) => [[path], true]), [[], true],
    [['docs/a.md', 'client/a.ts'], true], [['client/a.ts', 'docs/a.md'], true],
  ];
  for (const [paths, expected] of cases) {
    it(`${fmt(paths)} -> ${expected}`, async () => {
      requireScript();
      const { needsE2e } = await import('./e2e-needed.mjs');
      assert.ok(needsE2e, 'scripts/e2e-needed.mjs: expected an export named needsE2e, received none');
      const actual = needsE2e(paths);
      assert.equal(actual, expected, `needsE2e(${fmt(paths)}): expected ${expected}, received ${fmt(actual)}`);
    });
  }
});

// Git hooks set GIT_DIR and friends, which would point these repos at ours.
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT'))),
  PATH: `${dirname(process.execPath)}${delimiter}${process.env.PATH}`,
  GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com',
};
const scratch = mkdtempSync(join(tmpdir(), 'e2e-needed-'));
after(() => rmSync(scratch, { recursive: true, force: true }));
const temporaryFolder = () => mkdtempSync(join(scratch, 'case-'));
// No config files are read (see env), so no hooks path or signing applies.
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, stdio: 'pipe' });

/** Commits a change: `{ write: [paths], move: [[from, to]], remove: [paths] }`. */
function commit(repo, { write = [], move = [], remove = [] } = {}) {
  for (const path of write) {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), `contents of ${path}\n`.repeat(20));
  }
  for (const [from, to] of move) renameSync(join(repo, from), join(repo, to));
  for (const path of remove) rmSync(join(repo, path));
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '--allow-empty', '-m', 'change');
}

function newRepo() {
  const repo = temporaryFolder();
  git(repo, 'init', '-q', '-b', 'main', '--template=');
  commit(repo, { write: ['client/a.ts', 'docs/b.md'] });
  return repo;
}

describe('node scripts/e2e-needed.mjs <base> <head>', () => {
  const run = (cwd, args) => {
    requireScript();
    const { status, stdout, stderr } = spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: 'utf8' });
    return { status, stdout, received: `received exit ${status}, stdout ${fmt(stdout)}, stderr ${fmt(stderr)}` };
  };

  const cases = [
    ['a docs-only change', { write: ['docs/new.md'] }, false],
    ['a client change', { write: ['client/new.ts'] }, true],
    ['a deleted client file', { remove: ['client/a.ts'] }, true],
    ['client/a.ts moved to docs/a.ts', { move: [['client/a.ts', 'docs/a.ts']] }, true],
    ['docs/b.md moved to client/b.md', { move: [['docs/b.md', 'client/b.md']] }, true],
    ['docs/b.md moved to docs/c.md', { move: [['docs/b.md', 'docs/c.md']] }, false],
    ['unusual names in docs', { write: ['docs/é.md', 'docs/a b.md', 'docs/say "hi".md', 'é notes.md'] }, false],
    ['unusual names in docs and client', { write: ['docs/é.md', 'client/é b.ts'] }, true],
    ['no changed files', {}, true],
  ];
  for (const [name, change, needed] of cases) {
    it(`${name} -> needed=${needed}`, () => {
      const repo = newRepo();
      commit(repo, change);
      const { status, stdout, received } = run(repo, ['HEAD^1', 'HEAD']);
      assert.ok(status === 0 && stdout === `needed=${needed}\n`,
        `${name} ${fmt(change)}: expected exit 0 and only "needed=${needed}" on stdout, ${received}`);
    });
  }

  const failures = [
    ['an unknown base', ['no-such-ref', 'HEAD']],
    ['an unknown head', ['HEAD', 'no-such-ref']],
    ['no head', ['HEAD']], ['no arguments', []], ['an empty base', ['', 'HEAD']],
    ['a folder that is not a git repo', ['HEAD^1', 'HEAD'], temporaryFolder],
  ];
  for (const [name, args, folder = newRepo] of failures) {
    it(`${name} fails without a needed= line`, () => {
      const { status, stdout, received } = run(folder(), args);
      assert.ok(status !== 0 && !stdout.includes('needed='),
        `${name}, arguments ${fmt(args)}: expected a non-zero exit and no "needed=" on stdout, ${received}`);
    });
  }
});

/** Parses the part of YAML our workflows use; the root has no YAML dependency. */
function parseYaml(text) {
  const lines = text.split('\n');
  let at = 0;
  const indentOf = (line) => line.search(/\S/);
  const skipBlank = () => { while (at < lines.length && /^\s*(#|$)/.test(lines[at])) at += 1; };
  const scalar = (raw) => {
    const quoted = /^(['"])(.*)\1\s*(#.*)?$/.exec(raw);
    if (quoted) return quoted[2];
    const plain = raw.replace(/(^|\s+)#.*$/, '').trim();
    return /^\[.*\]$/.test(plain) ? plain.slice(1, -1).split(',').map((item) => scalar(item.trim())) : plain;
  };
  const atItem = () => /^\s*-\s/.test(lines[at]);
  const blockScalar = (parentIndent) => {
    const body = [];
    while (at < lines.length && (lines[at].trim() === '' || indentOf(lines[at]) > parentIndent)) body.push(lines[at++]);
    const indent = indentOf(body.find((line) => line.trim() !== '') ?? '');
    return body.map((line) => line.slice(indent)).join('\n').trimEnd();
  };
  const block = (indent) => {
    const isList = atItem();
    const result = isList ? [] : {};
    for (; at < lines.length && indentOf(lines[at]) === indent && atItem() === isList; skipBlank()) {
      if (isList) {
        lines[at] = lines[at].replace('-', ' ');
        const isMap = /^\s*[\w.-]+:(\s|$)/.test(lines[at]);
        result.push(isMap ? block(indentOf(lines[at])) : scalar(lines[at++].trim()));
        continue;
      }
      const [, key, value = ''] = /^\s*([\w.-]+):(?:\s+([^>].*))?$/.exec(lines[at++]) ?? [];
      assert.ok(key, `e2e.yml line ${at}: this test's small YAML reader cannot read ${fmt(lines[at - 1])}`);
      result[key] = scalar(value);
      if (/^\|[-+]?$/.test(result[key])) result[key] = blockScalar(indent);
      if (result[key] !== '') continue;
      skipBlank();
      const nested = at < lines.length ? indentOf(lines[at]) : -1;
      if (nested > indent || (nested === indent && atItem())) result[key] = block(nested);
    }
    return result;
  };
  skipBlank();
  const document = block(0);
  assert.equal(at, lines.length, `e2e.yml line ${at + 1}: this test's small YAML reader cannot read ${fmt(lines[at])}`);
  return document;
}
function job(name) {
  const { jobs } = parseYaml(readFileSync(workflowPath, 'utf8'));
  assert.ok(jobs?.[name], `e2e.yml: expected a job named "${name}", found ${fmt(Object.keys(jobs ?? {}))}`);
  return jobs[name];
}

const bare = (expression = '') => expression.replace(/^\$\{\{(.*)\}\}$/, '$1').replace(/\s+/g, ' ').trim();
const needsOf = ({ needs = [] }) => [needs].flat().sort();

describe('e2e.yml: job changes', () => {
  // Handles simple GitHub expressions: strings, ==, !=, &&, ||, ! and known values.
  const evaluate = (expression, known) => {
    const source = bare(expression).replace(/'[^']*'|[A-Za-z_][\w.-]*(\(\))?/g, (token) => {
      if (token.startsWith("'")) return fmt(token.slice(1, -1));
      if (/^steps\.[\w-]+\.outputs\.[\w-]+$/.test(token)) return fmt(known[token] ?? '');
      assert.ok(token in known, `e2e.yml: this test cannot evaluate "${token}" in ${fmt(expression)}`);
      return fmt(known[token]);
    });
    return new Function(`return (${source});`)();
  };
  const fill = (text, known) => text.replace(/\$\{\{.*?\}\}/g, (expression) => String(evaluate(expression, known)));

  /** Runs the job's shell steps in `repo` and returns its `needed` output. */
  const neededFor = (event, repo) => {
    const { steps, outputs } = job('changes');
    assert.ok(outputs?.needed, `e2e.yml job changes: expected an output named "needed", found ${fmt(outputs)}`);
    const known = { 'github.event_name': event, 'always()': true, 'success()': true, true: true, false: false };
    const outputFile = join(temporaryFolder(), 'output');
    for (const step of steps) {
      if (!step.run || (step.if && !evaluate(step.if, known))) continue;
      writeFileSync(outputFile, '');
      const stepEnv = Object.fromEntries(Object.entries(step.env ?? {}).map(([key, value]) => [key, fill(value, known)]));
      const { status, stdout, stderr } = spawnSync('bash', ['-e', '-c', fill(step.run, known)], {
        cwd: repo, encoding: 'utf8', env: { ...env, GITHUB_EVENT_NAME: event, ...stepEnv, GITHUB_OUTPUT: outputFile },
      });
      assert.equal(status, 0,
        `job changes on ${event}, step ${fmt(step.run)}: expected exit 0, received ${status}, output ${fmt(stdout + stderr)}`);
      for (const [, key, value] of readFileSync(outputFile, 'utf8').matchAll(/^([\w-]+)=(.*)$/gm)) {
        known[`steps.${step.id}.outputs.${key}`] = value;
      }
    }
    return fill(outputs.needed, known);
  };

  // HEAD is GitHub's merge commit, and the base has moved on since the PR branched.
  const cases = [
    ['pull_request', 'docs/pr.md', 'client/base.ts', 'false'],
    ['pull_request', 'client/pr.ts', 'docs/base.md', 'true'],
    ['workflow_dispatch', 'docs/pr.md', 'docs/base.md', 'true'],
  ];
  for (const [event, inPr, inBase, expected] of cases) {
    it(`${event}: PR changes ${inPr}, base changes ${inBase} -> needed=${expected}`, () => {
      requireScript();
      const repo = newRepo();
      cpSync(scriptsDir, join(repo, 'scripts'), { recursive: true });
      commit(repo);
      git(repo, 'checkout', '-q', '-b', 'pr');
      commit(repo, { write: [inPr] });
      git(repo, 'checkout', '-q', 'main');
      commit(repo, { write: [inBase] });
      git(repo, 'merge', '-q', '--no-ff', '-m', 'merge', 'pr');
      const actual = neededFor(event, repo);
      assert.equal(actual, expected,
        `${event}, PR changes ${inPr}, base changes ${inBase}: expected output needed=${expected}, received ${fmt(actual)}`);
    });
  }

  it('checks out enough history for HEAD^1', () => {
    const checkout = job('changes').steps.find(({ uses }) => uses?.startsWith('actions/checkout@'));
    const depth = checkout?.with?.['fetch-depth'];
    assert.ok(depth === '0' || Number(depth) >= 2,
      `job changes: expected actions/checkout with fetch-depth 0 or at least 2, received ${fmt(depth ?? 'the default of 1')}`);
  });
});

describe('e2e.yml: jobs that depend on changes', () => {
  for (const name of ['e2e-shard', 'e2e-release', 'e2e-crumbs-stack']) {
    it(`${name} runs only when E2E is needed`, () => {
      const actual = { needs: needsOf(job(name)), if: bare(job(name).if) };
      const expected = { needs: ['changes'], if: "needs.changes.outputs.needed == 'true'" };
      assert.deepEqual(actual, expected, `job ${name}: expected ${fmt(expected)}, received ${fmt(actual)}`);
    });
  }
});

describe('e2e.yml: required check e2e', () => {
  const RESULTS = ['success', 'failure', 'cancelled', 'skipped'];
  const COMBINATIONS = RESULTS.flatMap((CHANGES) =>
    RESULTS.flatMap((RESULT) => RESULTS.map((RELEASE) => ({ CHANGES, RESULT, RELEASE }))));

  const gate = () => {
    const runs = job('e2e').steps.filter(({ run }) => run);
    assert.ok(runs.length === 1 && !runs[0].run.includes('${{'),
      `job e2e: expected one run step, reading env vars and no \${{ }}, received ${fmt(runs)}`);
    return runs[0];
  };

  it('always runs and reads the results of the other jobs', () => {
    const [e2e, step] = [job('e2e'), gate()];
    const actual = {
      name: e2e.name, needs: needsOf(e2e), if: bare(e2e.if),
      env: Object.fromEntries(Object.entries(step.env ?? {}).map(([key, value]) => [key, bare(value)])),
      canBeIgnored: [step.if, step['continue-on-error'], e2e['continue-on-error']].some(Boolean),
    };
    const expected = {
      name: 'e2e', needs: ['changes', 'e2e-release', 'e2e-shard'], if: 'always()', canBeIgnored: false,
      env: {
        CHANGES: 'needs.changes.result', NEEDED: 'needs.changes.outputs.needed',
        RESULT: 'needs.e2e-shard.result', RELEASE: 'needs.e2e-release.result',
      },
    };
    assert.deepEqual(actual, expected, `job e2e: expected ${fmt(expected)}, received ${fmt(actual)}`);
  });

  for (const NEEDED of ['true', 'false', '', 'TRUE', '*', undefined]) {
    it(`NEEDED=${NEEDED === undefined ? '(unset)' : fmt(NEEDED)} with every combination of results`, async () => {
      const { run } = gate();
      const allJobs = { true: 'success', false: 'skipped' }[NEEDED];
      const outcomes = await Promise.all(COMBINATIONS.map((results) => new Promise((resolve) => {
        const { CHANGES, RESULT, RELEASE } = results;
        const passes = CHANGES === 'success' && allJobs !== undefined && RESULT === allJobs && RELEASE === allJobs;
        const values = NEEDED === undefined ? results : { ...results, NEEDED };
        execFile('bash', ['-e', '-c', run], { env: { PATH: env.PATH, ...values } }, (error, _stdout, stderr) => {
          const received = `received ${error?.code ?? 0} ${stderr.trim()}`;
          resolve(!error === passes ? '' : `${fmt(values)}: expected ${passes ? 'exit 0' : 'a non-zero exit'}, ${received}`);
        });
      })));
      const wrong = outcomes.filter(Boolean);
      assert.equal(wrong.length, 0, `the e2e check is wrong for ${wrong.length} of 64 combinations:\n${wrong.join('\n')}`);
    });
  }
});
