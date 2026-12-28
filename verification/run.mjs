#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHECKS, PLANTED_BUGS } from './checks.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const TIME_LIMIT_MS = 300_000;

const CLANG_FLAGS = [
  '-std=c17', '-Wall', '-Wextra', '-Werror', '-O1', '-g',
  '-fsanitize=address,undefined', '-fno-sanitize-recover=all',
];
const CBMC_FLAGS = [
  '--unwinding-assertions', '--bounds-check', '--pointer-check', '--div-by-zero-check',
  '--signed-overflow-check', '--no-malloc-may-fail', '--sat-solver', 'cadical',
];

/**
 * Runs a command: its exit code and output when it ended by itself, which includes crashing, or
 * `code: 'stopped'` and why when it never started, ran out of time or was killed.
 */
const run = (command, args) =>
  new Promise((resolve) => {
    const child = spawn(command, args, { cwd: root, timeout: TIME_LIMIT_MS, killSignal: 'SIGKILL' });
    let output = '';
    const keep = (chunk) => { output += chunk; };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.on('error', (error) => resolve({ code: 'stopped', output: String(error) }));
    child.on('close', (code, signal) => {
      if (signal !== 'SIGKILL') resolve({ code: code ?? signal, output });
      else resolve({ code: 'stopped', output: `killed, or still running after ${TIME_LIMIT_MS / 1000} s` });
    });
  });

const definesOf = (check, source) => [`-DSOURCE="${source}"`, ...check.defines.map((name) => `-D${name}`)];

/** CBMC exits 0 when everything holds, 10 when something fails, and anything else on an error. */
const runCbmc = async (check, source) => {
  const { code, output } = await run('cbmc', [
    `verification/cbmc/${check.harness}`, ...definesOf(check, source),
    '--unwind', String(check.unwind), ...CBMC_FLAGS,
  ]);
  if (code === 0) return { status: 'passed', detail: 'proved' };
  if (code === 10) {
    const failures = output.split('\n').filter((line) => line.endsWith(': FAILURE'));
    return { status: 'failed', detail: failures.join('\n') };
  }
  return { status: 'broken', detail: output };
};

const runExhaustive = async (check, source, program) => {
  const built = await run('clang', [
    ...CLANG_FLAGS, `verification/exhaustive/${check.harness}`, ...definesOf(check, source), '-o', program,
  ]);
  if (built.code !== 0) return { status: 'broken', detail: built.output };
  const { code, output } = await run(program, []);
  if (code === 'stopped') return { status: 'broken', detail: output };
  return { status: code === 0 ? 'passed' : 'failed', detail: output.trim() };
};

const plant = ({ find, replace, at = 0 }, code) => {
  const pieces = code.split(find);
  if (pieces.length <= at + 1) return null;
  return pieces.slice(0, at + 1).join(find) + replace + pieces.slice(at + 1).join(find);
};

/** The jobs to run: every check on the real C, and on a copy with each planted bug. */
const jobsFor = (checks, folder) => {
  const runCheck = (check, source, id) =>
    check.tool === 'cbmc' ? runCbmc(check, source) : runExhaustive(check, source, join(folder, id));
  const real = checks.map((check, i) => ({
    name: check.name,
    wanted: 'passed',
    start: () => runCheck(check, join(root, check.source), `check-${i}`),
  }));
  const planted = PLANTED_BUGS.flatMap((bug, i) => {
    const check = checks.find(({ name }) => name === bug.check);
    if (!check) return [];
    const name = `${check.name}, planted bug: ${bug.bug}`;
    const code = plant(bug, readFileSync(join(root, check.source), 'utf8'));
    if (code === null) {
      const detail = `${basename(check.source)} no longer has "${bug.find}". Update it in verification/checks.mjs.`;
      return [{ name, wanted: 'failed', start: async () => ({ status: 'broken', detail }) }];
    }
    const source = join(folder, `planted-${i}.c`);
    writeFileSync(source, code);
    return [{ name, wanted: 'failed', start: () => runCheck(check, source, `planted-${i}`) }];
  });
  return [...real, ...planted];
};

/** The pages' C files that no check covers. */
const uncheckedSources = () => {
  const pages = join(root, 'client/src/visualiser-src');
  const covered = new Set(CHECKS.map(({ source }) => join(root, source)));
  return readdirSync(pages, { recursive: true })
    .map((path) => join(pages, path))
    .filter((path) => path.endsWith('.c') && basename(dirname(path)) === 'c' && !covered.has(path));
};

const main = async () => {
  const unknown = PLANTED_BUGS.filter((bug) => !CHECKS.some(({ name }) => name === bug.check));
  if (unknown.length) {
    console.error(`Planted bugs name checks that don't exist: ${unknown.map(({ check }) => check).join(', ')}`);
    return 1;
  }
  const filters = process.argv.slice(2).filter((arg) => arg !== '--');
  const checks = CHECKS.filter(({ name }) => !filters.length || filters.some((text) => name.includes(text)));
  if (!checks.length) {
    console.error(`No check matches ${filters.join(', ')}. The checks: ${CHECKS.map(({ name }) => name).join(', ')}`);
    return 1;
  }
  const tools = new Set(checks.map(({ tool }) => (tool === 'cbmc' ? 'cbmc' : 'clang')));
  const missing = [...tools].filter((tool) => spawnSync(tool, ['--version']).status !== 0);
  if (missing.length) {
    console.error(`Install ${missing.join(' and ')} first (see verification/README.md).`);
    return 1;
  }

  const folder = mkdtempSync(join(tmpdir(), 'structs-verify-'));
  let wrong = 0;
  try {
    const queue = jobsFor(checks, folder);
    const total = queue.length;
    const work = async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const started = performance.now();
        // eslint-disable-next-line no-await-in-loop
        const { status, detail } = await job.start();
        const seconds = ((performance.now() - started) / 1000).toFixed(1);
        const ok = status === job.wanted;
        if (!ok) wrong += 1;
        const result = job.wanted === 'passed' ? detail : 'caught';
        console.log(`${ok ? '✓' : '✗'} ${job.name} (${seconds} s)${ok ? `: ${result}` : ''}`);
        if (!ok) console.log(status === 'passed' ? '  The check missed the planted bug.' : detail.replace(/^/gm, '  '));
      }
    };
    await Promise.all(Array.from({ length: availableParallelism() }, work));
    uncheckedSources().forEach((path) => console.log(`- ${basename(path)} has no check yet`));
    console.log(wrong ? `\n${wrong} of ${total} went wrong.` : `\nAll ${total} went as expected.`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  return wrong ? 1 : 0;
};

process.exitCode = await main();
