import type { FullConfig, Reporter, Suite, TestCase, TestRun } from '@playwright/test/reporter';

/**
 * Shards the suite round-robin instead of Playwright's contiguous slices, so a
 * long spec such as visualiser-parity.spec.ts is spread over every shard
 * rather than filling the last two.
 */
export default class BalancedShardReporter implements Reporter {
  async preprocess({ config, suite, testRun }: { config: FullConfig; suite: Suite; testRun: TestRun }) {
    const { shard } = config;
    if (!shard) return;
    testRun.skipSharding();

    const dependencies = new Set(config.projects.flatMap((project) => project.dependencies));
    const groups: TestCase[][] = [];
    for (const project of suite.suites) {
      if (!dependencies.has(project.project()?.name ?? '')) collectGroups(project, testRun, groups);
    }
    groups.forEach((group, i) => {
      if (i % shard.total !== shard.current - 1) group.forEach((test) => testRun.exclude(test));
    });
  }

  printsToStdio() {
    return false;
  }
}

/** Tests that must share a worker, in suite order: a serial or non-parallel suite is one group, any other test its own. */
function collectGroups(suite: Suite, testRun: TestRun, groups: TestCase[][]) {
  for (const entry of suite.entries()) {
    if (entry.type === 'test') groups.push([entry]);
    else if (testRun.mode(entry) === 'parallel') collectGroups(entry, testRun, groups);
    else groups.push(entry.allTests());
  }
}
