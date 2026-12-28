// Editing a PR's title or description starts an E2E run that tests nothing. It is then the
// newest run, the one GitHub reads the required check from, so it repeats the real result.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TEXT_EDIT_TITLE, testedResult } from './e2e-tested-result.mjs';

const SHA = 'abc123';
const run = (id, over = {}) => ({ id, run_number: id, status: 'completed', display_title: 'fix: a bug', html_url: `https://runs/${id}`, ...over });
const textEdit = (id) => run(id, { display_title: TEXT_EDIT_TITLE });
const jobs = (conclusion) => [{ name: 'e2e (1/5)', conclusion: 'success' }, { name: 'e2e', conclusion }, { name: 'changes', conclusion: 'success' }];

/** GitHub's API with these runs. `later` holds the statuses a run goes through each time it is asked for again. */
function github({ runs, jobsOf = {}, later = [] }) {
  const calls = [];
  const sleeps = [];
  const api = async (path) => {
    calls.push(path);
    if (path.startsWith('actions/workflows/e2e.yml/runs?')) return { workflow_runs: runs };
    const [, id, rest] = /^actions\/runs\/(\d+)(\/jobs\?.*)?$/.exec(path) ?? assert.fail(`unexpected API path ${path}`);
    return rest ? { jobs: jobsOf[id] ?? [] } : { status: later.shift() ?? assert.fail(`run ${id} was asked for again after it completed`) };
  };
  return { api, calls, sleeps, sleep: async (ms) => sleeps.push(ms) };
}

const cases = [
  ['the run that tested the commit passed', { runs: [textEdit(2), run(1)], jobsOf: { 1: jobs('success') } }, 1, 'success'],
  ['it failed', { runs: [textEdit(2), run(1)], jobsOf: { 1: jobs('failure') } }, 1, 'failure'],
  ['several text edits came after it', { runs: [textEdit(4), textEdit(3), run(2)], jobsOf: { 2: jobs('success'), 3: jobs('success') } }, 2, 'success'],
  ['a retarget tested it again and failed', { runs: [run(1), textEdit(3), run(2)], jobsOf: { 1: jobs('success'), 2: jobs('failure') } }, 2, 'failure'],
  ['it was cancelled before its last job', { runs: [textEdit(2), run(1, { conclusion: 'cancelled' })] }, 1, undefined],
];

describe('testedResult', () => {
  for (const [name, state, id, conclusion] of cases) {
    it(`${name} -> run ${id}, ${conclusion}`, async () => {
      const actual = await testedResult(github(state), SHA);
      assert.deepEqual(actual, { url: `https://runs/${id}`, conclusion }, `${name}: received ${JSON.stringify(actual)}`);
    });
  }

  it('asks only for pull request runs of the commit', async () => {
    const fake = github({ runs: [run(1)], jobsOf: { 1: jobs('success') } });
    await testedResult(fake, SHA);
    const query = new URLSearchParams(fake.calls[0].split('?')[1]);
    assert.deepEqual([query.get('head_sha'), query.get('event')], [SHA, 'pull_request'], `first request was ${fake.calls[0]}`);
  });

  it('waits for a run that is still going', async () => {
    const fake = github({ runs: [textEdit(2), run(1, { status: 'queued' })], later: ['in_progress', 'in_progress', 'completed'], jobsOf: { 1: jobs('success') } });
    const actual = await testedResult(fake, SHA);
    assert.equal(actual.conclusion, 'success', 'queued, in progress twice, then completed: expected the final result');
    assert.equal(fake.sleeps.length, 3, `expected one wait before each of the 3 status requests, received ${fake.sleeps.length}`);
  });

  it('finds no result when only text edits ran', async () => {
    assert.equal(await testedResult(github({ runs: [textEdit(2), textEdit(1)] }), SHA), undefined, 'text edits test nothing, so they give no result');
  });
});
