import { test, expect, type Browser } from '@playwright/test';
import { DebuggerPage } from '../support/debugger-page';
import { DebuggerPictures, FAST } from '../support/debugger-pictures';
import { runDifferences } from '../support/debugger-differences';
import { DEBUGGER_PROGRAMS, MAX_STEPS, type DebuggerProgram } from '../support/debugger-programs';
import { readDebuggerRecording, writeDebuggerRecording, type RecordedStep } from '../support/debugger-steps-files';
import { clientCommit } from '../support/visualiser-steps-files';

/**
 * Records what the visual debugger draws at every step of each program in debugger-programs.ts into
 * e2e/fixtures/debugger-steps/<program>.json, for debugger-drawings.spec.ts (docs/structs-compiler.md, section 13).
 * Run it with `pnpm run e2e:record-debugger`.
 *
 * Each program is stepped twice in a fresh light-theme browser: once at 1440x900 with the clocks the page draws by FAST times
 * faster, as the replay does (e2e/support/page-speed.ts), and once at 1280x800 in real time. The two must read the
 * same, or nothing is written: that shows the faster clocks read what a user sees, and that the window's size
 * doesn't matter.
 *
 * A new recording says it isn't checked by hand yet, unless what it draws is the same as the recording it replaces,
 * whose `checked` it keeps. Where the drawing is wrong, fix the debugger or list the program as a known failure:
 * never record a wrong drawing as right.
 */

const TAKES: { speed: number; viewport: { width: number; height: number } }[] = [
  { speed: FAST, viewport: { width: 1440, height: 900 } },
  { speed: 1, viewport: { width: 1280, height: 800 } },
];

const METHOD =
  'e2e/record-debugger/debugger-steps.spec.ts (pnpm run e2e:record-debugger) opened the program in /debugger in a fresh ' +
  'light-theme browser, compiled it and pressed step forward until the session ended, typing the input (if any) when ' +
  'its line was first highlighted. After each step it read the line highlighted and the canvas once nothing moved ' +
  '(e2e/support/debugger-pictures.ts), and wrote what is drawn and where (e2e/support/debugger-picture.ts). It took ' +
  'the program twice, at 1440x900 with the page\'s clocks 40 times faster and at 1280x800 in real time, and the two ' +
  'were the same.';

const NOT_CHECKED = 'NOT CHECKED BY HAND YET. Go through every step against the C, and write here what was checked.';

/** Steps `program` once in a fresh browser. */
const take = async (browser: Browser, program: DebuggerProgram, { speed, viewport }: (typeof TAKES)[number]) => {
  const context = await browser.newContext({ viewport, colorScheme: 'light' });
  try {
    const debuggerPage = new DebuggerPage(await context.newPage());
    const pictures = new DebuggerPictures(debuggerPage, speed);
    await pictures.open(program);
    const steps = await pictures.forward(program, MAX_STEPS);
    return { steps, errors: debuggerPage.consoleErrors() };
  } finally {
    await context.close();
  }
};

const RECORDED = new Date().toISOString().slice(0, 10);

type Take = Awaited<ReturnType<typeof take>>;

/** Why the two takes can't be written, in words; empty when they can. */
const takeProblems = (program: DebuggerProgram, first: Take, second: Take): string[] => [
  ...(first.steps.length === second.steps.length ? [] : [`the take at ${FAST}x has ${first.steps.length} steps, the one in real time ${second.steps.length}`]),
  ...runDifferences(program.file, first.steps, second.steps).map((difference) => `real time differs from ${FAST}x at ${difference}`),
  ...first.steps.flatMap(({ fading }, i) => (fading ? [`step ${i + 1} is still fading once nothing moves: ${fading.join(', ')}`] : [])),
  ...first.errors.map((error) => `the take at ${FAST}x logged ${error}, which may mean a wrong drawing: check it`),
  ...second.errors.map((error) => `the take in real time logged ${error}, which may mean a wrong drawing: check it`),
];

/** The `about` of the new recording of `program`. */
const aboutOf = (program: DebuggerProgram, steps: RecordedStep[]): Record<string, string> => {
  const before = readDebuggerRecording(program.file);
  const drawnOf = (all: RecordedStep[]) => JSON.stringify(all.map(({ line, drawn }) => ({ line, drawn })));
  return {
    program: `e2e/programs/${program.file}`,
    client: clientCommit(),
    recorded: RECORDED,
    method: METHOD,
    ...(program.input ? { input: `typed ${program.input.lines.join(', ')} and Ctrl+D when line ${program.input.line} was first highlighted` } : {}),
    checked: before && drawnOf(before.steps) === drawnOf(steps) ? (before.about.checked ?? NOT_CHECKED) : NOT_CHECKED,
  };
};

test.describe('record what the debugger draws at every step', () => {
  for (const program of DEBUGGER_PROGRAMS) {
    test(program.file, async ({ browser }) => {
      const [first, second] = [await take(browser, program, TAKES[0]), await take(browser, program, TAKES[1])];
      expect(
        takeProblems(program, first, second),
        `${program.file}: the take at ${FAST}x real time at 1440x900 should read the same as the one in real time at 1280x800, settled and with no console errors, or nothing is written`,
      ).toEqual([]);
      const steps: RecordedStep[] = first.steps.map(({ line, drawn, places }) => ({ line, drawn, places }));
      writeDebuggerRecording(program.file, { about: aboutOf(program, steps), steps });
    });
  }
});
