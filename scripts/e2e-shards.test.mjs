// Checks how `playwright test --shard=k/5` splits the e2e suite, as CI runs
// it (.github/workflows/e2e.yml). Built-in sharding cuts the ordered test
// list into five contiguous slices, so the slow visualiser-parity tests all
// landed in the last shards. The config's balancing reporter deals groups of
// tests to shards round-robin instead.
//
// Each check lists the tests with `playwright test --list`, which loads the
// config, its reporters and the test files but starts no web server and runs
// nothing. The listings keep the config's own reporters (no --reporter
// override), so the balancing reporter's wiring is what gets tested; the
// config's `list` reporter prints one line per test in list mode.

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const playwright = join(repoRoot, 'node_modules', '.bin', 'playwright');
const config = 'e2e/playwright.config.ts';
const TOTAL = 5;
const PARITY_FILE = 'visualiser-parity.spec.ts';
const SERIAL_FILE = 'crumbs-stack.spec.ts';

// Each listing gets folders of its own, so the parallel listings can't
// disturb one another:
// - The html reporter in the config writes a report even in list mode. Its
//   own report folder also leaves a developer's e2e/playwright-report alone.
// - Playwright caches transformed test files in
//   $PLAYWRIGHT_TRANSFORM_CACHE_DIR, else $PWTEST_CACHE_DIR, else under
//   os.tmpdir(). When several processes fill one empty cache at once, some of
//   them print wrong line numbers for tests (seen in CI as
//   crumbs-about.spec.ts:92:5 for a test on line 110), so the listings
//   disagree. Pointing both variables and TMPDIR at folders of the listing's
//   own avoids that, whatever the outer environment sets.
const scratch = mkdtempSync(join(tmpdir(), 'e2e-shards-test-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

let runCount = 0;

function command(args, env) {
  const shown = Object.entries(env)
    .filter(([key]) => key === 'E2E_CLOCK_URL')
    .map(([key, value]) => `${key}=${value} `)
    .join('');
  return `${shown}node_modules/.bin/playwright ${args.join(' ')}`;
}

// Runs one listing and returns the test lines, in the order printed.
function list({ shard, clock = false, extraArgs = [] } = {}) {
  const args = ['test', '-c', config, '--list', ...extraArgs];
  if (shard !== undefined) args.push(`--shard=${shard}/${TOTAL}`);
  const own = join(scratch, `run-${runCount++}`);
  mkdirSync(join(own, 'tmp'), { recursive: true });
  const env = {
    ...process.env,
    FORCE_COLOR: '0',
    PLAYWRIGHT_HTML_OUTPUT_DIR: join(own, 'report'),
    PLAYWRIGHT_TRANSFORM_CACHE_DIR: join(own, 'transform-cache'),
    PWTEST_CACHE_DIR: join(own, 'transform-cache'),
    TMPDIR: join(own, 'tmp'),
  };
  delete env.PW_TEST_REPORTER;
  delete env.E2E_CLOCK_URL;
  if (clock) env.E2E_CLOCK_URL = 'http://127.0.0.1:8081/clock';
  const shown = command(args, clock ? { E2E_CLOCK_URL: env.E2E_CLOCK_URL } : {});

  return new Promise((resolve, reject) => {
    execFile(playwright, args, { cwd: repoRoot, env, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) {
        reject(
          new Error(
            `\`${shown}\` failed (exit ${error.code}).\n--- stderr ---\n${stderr.slice(-4000)}\n--- stdout (last 4000 chars) ---\n${stdout.slice(-4000)}`,
          ),
        );
        return;
      }
      const plain = stdout.replace(/\x1b\[[0-9;]*m/g, '');
      const tests = plain
        .split('\n')
        .map((line) => line.match(/^\s+\[chromium\] › (.+?)\s*$/))
        .filter(Boolean)
        .map((match) => match[1]);
      const totalLine = plain.match(/^Total: (\d+) tests?/m);
      if (!totalLine) {
        reject(new Error(`\`${shown}\` printed no "Total: N tests" line, so its listing can't be read.\n--- stdout (last 4000 chars) ---\n${stdout.slice(-4000)}`));
        return;
      }
      if (Number(totalLine[1]) !== tests.length) {
        reject(
          new Error(
            `\`${shown}\` says "Total: ${totalLine[1]}" but ${tests.length} lines like "  [chromium] › file:line:col › title" were read from it.\n--- stdout (last 4000 chars) ---\n${stdout.slice(-4000)}`,
          ),
        );
        return;
      }
      resolve({ command: shown, tests });
    });
  });
}

// Every listing one environment needs, started together: the unsharded list
// with the config's reporters, one per shard, and, when withPlain is set,
// Playwright's own unsharded list for the "no --shard changes nothing" check.
function listingsFor(clock, { withPlain }) {
  const shards = Array.from({ length: TOTAL }, (_, i) => i + 1);
  return Promise.all([
    list({ clock }),
    // A CLI --reporter override replaces the config's reporters, so this is
    // Playwright's own unsharded list with no balancing reporter loaded.
    withPlain ? list({ clock, extraArgs: ['--reporter=list'] }) : null,
    ...shards.map((shard) => list({ shard, clock })),
  ]).then(([unsharded, plain, ...byShard]) => ({ unsharded, plain, byShard }));
}

// Started once, at import, so all 13 listings (7 + 6) run in parallel.
const ciListings = listingsFor(false, { withPlain: true });
const clockListings = listingsFor(true, { withPlain: false });
ciListings.catch(() => {});
clockListings.catch(() => {});

const fileOf = (test) => test.split(':')[0];
const sample = (items, n = 10) =>
  items.length === 0 ? '(none)' : items.slice(0, n).map((t) => `\n    ${t}`).join('') + (items.length > n ? `\n    ...and ${items.length - n} more` : '');

function countMultiset(tests) {
  const counts = new Map();
  for (const t of tests) counts.set(t, (counts.get(t) ?? 0) + 1);
  return counts;
}

function checkPartition({ unsharded, byShard }, label) {
  const unshardedCounts = countMultiset(unsharded.tests);
  const repeatedInUnsharded = [...unshardedCounts].filter(([, n]) => n > 1).map(([t]) => t);
  assert.deepEqual(
    repeatedInUnsharded,
    [],
    `${label}: the unsharded listing (\`${unsharded.command}\`) has lines that appear more than once, so tests can't be told apart by their "file:line:col › title" line:${sample(repeatedInUnsharded)}`,
  );
  assert.ok(unsharded.tests.length > 0, `${label}: \`${unsharded.command}\` listed no tests at all`);

  // Which shards list each test.
  const shardsOf = new Map();
  byShard.forEach(({ tests }, i) => {
    for (const t of tests) shardsOf.set(t, [...(shardsOf.get(t) ?? []), i + 1]);
  });

  const inTwo = [...shardsOf].filter(([, s]) => s.length > 1).map(([t, s]) => `${t}  (in shards ${s.join(', ')})`);
  assert.deepEqual(inTwo, [], `${label}: with --shard=k/${TOTAL}, ${inTwo.length} test(s) are listed more than once across shards 1..${TOTAL}; each should run in exactly one shard:${sample(inTwo)}`);

  const missing = unsharded.tests.filter((t) => !shardsOf.has(t));
  assert.deepEqual(
    missing,
    [],
    `${label}: ${missing.length} of the ${unsharded.tests.length} tests in the unsharded listing are in none of shards 1..${TOTAL}, so CI would never run them:${sample(missing)}`,
  );

  const extra = [...shardsOf.keys()].filter((t) => !unshardedCounts.has(t)).map((t) => `${t}  (in shard ${shardsOf.get(t).join(', ')})`);
  assert.deepEqual(extra, [], `${label}: ${extra.length} test(s) are listed by a shard but not by the unsharded listing (\`${unsharded.command}\`):${sample(extra)}`);

  const sizes = byShard.map(({ tests }) => tests.length);
  const sum = sizes.reduce((a, b) => a + b, 0);
  assert.equal(
    sum,
    unsharded.tests.length,
    `${label}: shards 1..${TOTAL} list ${sizes.join(' + ')} = ${sum} tests between them; the unsharded listing has ${unsharded.tests.length}`,
  );
}

describe(`--shard=k/${TOTAL} as CI runs it (config's own reporters, no E2E_CLOCK_URL)`, () => {
  it('with no --shard, the config lists the same tests in the same order as Playwright with no extra reporters', async () => {
    const { unsharded, plain } = await ciListings;
    const lost = plain.tests.filter((t) => !unsharded.tests.includes(t));
    const added = unsharded.tests.filter((t) => !plain.tests.includes(t));
    assert.deepEqual(
      { lost, added },
      { lost: [], added: [] },
      `Without --shard the balancing reporter should change nothing. \`${plain.command}\` (config reporters replaced) lists ${plain.tests.length} tests; \`${unsharded.command}\` (config reporters) lists ${unsharded.tests.length}.\n  dropped by the config's reporters:${sample(lost)}\n  added by the config's reporters:${sample(added)}`,
    );
    assert.deepEqual(
      unsharded.tests,
      plain.tests,
      `Without --shard the order of the listing should be unchanged: \`${unsharded.command}\` vs \`${plain.command}\` list the same tests in a different order`,
    );
  });

  it(`shards 1..${TOTAL} together list every test in the unsharded list exactly once`, async () => {
    checkPartition(await ciListings, 'CI (no E2E_CLOCK_URL)');
  });

  it(`every shard gets floor(P/${TOTAL}) or ceil(P/${TOTAL}) of the P tests in ${PARITY_FILE}`, async () => {
    const { unsharded, byShard } = await ciListings;
    const parity = unsharded.tests.filter((t) => fileOf(t) === PARITY_FILE).length;
    assert.ok(
      parity >= TOTAL,
      `\`${unsharded.command}\` lists ${parity} tests in ${PARITY_FILE}; expected at least ${TOTAL} (one per shard) for this check to mean anything`,
    );
    const low = Math.floor(parity / TOTAL);
    const high = Math.ceil(parity / TOTAL);
    const perShard = byShard.map(({ tests }) => tests.filter((t) => fileOf(t) === PARITY_FILE).length);
    const table = perShard.map((n, i) => `shard ${i + 1}/${TOTAL}: ${n}`).join(', ');
    const off = perShard.map((n, i) => ({ shard: i + 1, n })).filter(({ n }) => n < low || n > high);
    assert.deepEqual(
      off.map(({ shard, n }) => `shard ${shard}/${TOTAL} has ${n}`),
      [],
      `The ${parity} ${PARITY_FILE} tests should be spread evenly, ${low}${high === low ? '' : ` or ${high}`} per shard. Per shard: ${table}`,
    );
  });

  it('every shard lists at least one test', async () => {
    const { byShard } = await ciListings;
    const sizes = byShard.map(({ tests }, i) => `shard ${i + 1}/${TOTAL}: ${tests.length}`);
    const empty = byShard.map(({ tests }, i) => ({ shard: i + 1, n: tests.length })).filter(({ n }) => n === 0);
    assert.deepEqual(empty, [], `Each shard is a CI job and should run some tests. Tests per shard: ${sizes.join(', ')}`);
  });
});

describe(`--shard=k/${TOTAL} with E2E_CLOCK_URL set, so ${SERIAL_FILE} is collected`, () => {
  it(`shards 1..${TOTAL} together list every test in the unsharded list exactly once`, async () => {
    checkPartition(await clockListings, 'with E2E_CLOCK_URL');
  });

  it(`the serial suite in ${SERIAL_FILE} (test.describe.configure({ mode: 'serial' })) stays in one shard`, async () => {
    const { unsharded, byShard } = await clockListings;
    const serial = unsharded.tests.filter((t) => fileOf(t) === SERIAL_FILE);
    assert.ok(
      serial.length >= 2,
      `\`${unsharded.command}\` lists ${serial.length} test(s) in ${SERIAL_FILE}; expected its serial suite's tests (3 today) so the check can see whether they're split:${sample(serial)}`,
    );
    const where = serial.map((t) => ({ t, shards: byShard.map(({ tests }, i) => (tests.includes(t) ? i + 1 : null)).filter(Boolean) }));
    const shardsUsed = [...new Set(where.flatMap(({ shards }) => shards))].sort();
    assert.equal(
      shardsUsed.length,
      1,
      `All ${serial.length} tests of the serial suite in ${SERIAL_FILE} should be in the same one shard, but they are in shards [${shardsUsed.join(', ')}]:${sample(where.map(({ t, shards }) => `${t}  -> shard ${shards.join(', ') || 'none'}`))}`,
    );
    // Same order inside the shard as in the file, since serial tests depend
    // on the ones before them.
    const shardTests = byShard[shardsUsed[0] - 1].tests.filter((t) => fileOf(t) === SERIAL_FILE);
    assert.deepEqual(
      shardTests,
      serial,
      `Shard ${shardsUsed[0]}/${TOTAL} should list the ${SERIAL_FILE} serial tests in file order`,
    );
  });
});
