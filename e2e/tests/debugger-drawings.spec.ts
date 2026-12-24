import { test, expect } from '../support/test';
import type { DebuggerPage } from '../support/debugger-page';
import { DebuggerPictures, FAST, type ShownStep } from '../support/debugger-pictures';
import { runDifferences } from '../support/debugger-differences';
import { FRAMES_SPEED, frameProblems } from '../support/debugger-frames';
import { DEBUGGER_PROGRAMS, MAX_STEPS, type DebuggerProgram } from '../support/debugger-programs';
import { readDebuggerRecording, recordedPrograms, type DebuggerRecording } from '../support/debugger-steps-files';
import type { RawCanvas } from '../support/canvas-reader';
import { describeLine } from '../support/gdb-recording';

// What the visual debugger draws at every step (docs/structs-compiler.md, section 13), replayed against the
// recordings in e2e/fixtures/debugger-steps/ (pnpm run e2e:record-debugger writes them; e2e/README.md says how).
// Each program in e2e/support/debugger-programs.ts is stepped forward to its end, back to its start, and played to
// its end with Play, and every step is compared with the recording: the line highlighted, every tree and list
// node, every arrow by the nodes at its ends, every name and its node, arrows with no arrowhead, and each node's
// place in canvas units. The clocks the page draws by run FAST times faster (e2e/support/page-speed.ts); the recorder shows
// that reads the same as real time.

const recordingOf = (file: string): DebuggerRecording => {
  const recording = readDebuggerRecording(file);
  if (!recording) throw new Error(`${file}: there's no recording in e2e/fixtures/debugger-steps/ (pnpm run e2e:record-debugger writes it)`);
  return recording;
};

const lines = (problems: string[]) => problems.map((problem) => `\n  ${problem}`).join('');

/** Steps from the last step back to the first, reading each. Returns the steps read, with their numbers. */
const stepBack = async (pictures: DebuggerPictures, file: string, from: number) => {
  const steps: ShownStep[] = [];
  const numbers: number[] = [];
  for (let number = from - 1; number >= 1; number--) {
    steps.push(await pictures.back(`${file}, stepping back to step ${number}`));
    numbers.push(number);
  }
  return { steps, numbers };
};

/** Compiles again, types the input, presses Play until the session ends, and reads the last step and the first. */
const playToTheEnd = async (debuggerPage: DebuggerPage, pictures: DebuggerPictures, program: DebuggerProgram) => {
  await debuggerPage.startSession();
  for (const line of program.input?.lines ?? []) await debuggerPage.typeLine(line);
  if (program.input) await debuggerPage.sendEndOfFile();
  await pictures.playToTheEnd(`${program.file}, compiled again and played`);
  const fetched = await pictures.stepsFetched();
  const last = await pictures.jumpTo(fetched - 1, `${program.file}, played, then End on the slider`);
  const first = await pictures.jumpTo(0, `${program.file}, played, then Home on the slider`);
  return { fetched, last, first };
};

test.describe('what the debugger draws at every step', () => {
  for (const program of DEBUGGER_PROGRAMS) {
    test(`${program.file}: every step forward, back and played draws as recorded, with no console errors`, async ({ debuggerPage }) => {
      test.setTimeout(120_000);
      const { file } = program;
      const recording = recordingOf(file);
      const total = recording.steps.length;
      const pictures = new DebuggerPictures(debuggerPage, FAST);
      await pictures.open(program);

      const forward = await pictures.forward(program, MAX_STEPS);
      expect.soft(`${forward.length} steps`, `${file}: steps forward from Compile until the session ended`).toBe(`${total} steps`);
      const forwardProblems = runDifferences(file, recording.steps, forward);
      expect.soft(forwardProblems, `${file} stepped forward: steps that don't draw as recorded:${lines(forwardProblems)}\n`).toEqual([]);

      const back = await stepBack(pictures, file, forward.length);
      const backProblems = runDifferences(file, recording.steps, back.steps, back.numbers);
      expect.soft(backProblems, `${file} stepped back from the end: steps that don't draw as recorded:${lines(backProblems)}\n`).toEqual([]);

      const played = await playToTheEnd(debuggerPage, pictures, program);
      expect.soft(`${played.fetched} steps`, `${file}: steps the slider reaches once Play has run the program to its end`).toBe(`${total} steps`);
      const playProblems = [
        ...runDifferences(file, recording.steps, [played.last], [total]),
        ...runDifferences(file, recording.steps, [played.first], [1]),
      ];
      expect.soft(playProblems, `${file} played to its end, then End and Home on the slider: steps that don't draw as recorded:${lines(playProblems)}\n`).toEqual([]);

      expect.soft(debuggerPage.consoleErrors(), `${file} stepped forward, back, and played: errors the page logged or threw`).toEqual([]);
    });
  }

  test('every recording in e2e/fixtures/debugger-steps is of a program in debugger-programs.ts', () => {
    const programs = new Set(DEBUGGER_PROGRAMS.map(({ file }) => file));
    expect(
      recordedPrograms().filter((file) => !programs.has(file)),
      'each recording should belong to a program in e2e/support/debugger-programs.ts; one removed or renamed leaves its recording behind',
    ).toEqual([]);
  });
});

/** How many times a step is played before frames too far apart to judge it count as a problem. */
const PLAYS = 3;

/**
 * Plays step `step` of `file`, reading the canvas at every animation frame, and again (stepping back first) while
 * nothing is wrong but the frames were too far apart to judge a move. Returns what's wrong in any play, the frames
 * of the last, and whether the session goes on.
 */
const playStep = async (pictures: DebuggerPictures, file: string, step: number, before: RawCanvas | undefined) => {
  let played = await pictures.playNextStep(`${file} step ${step}`, before);
  let found = frameProblems(played.before, played.frames, played.after);
  const problems = [...found.problems];
  const active = played.active;
  for (let play = 2; play <= PLAYS && problems.length === 0 && found.unjudged.length > 0; play++) {
    await pictures.back(`${file}, back from step ${step} to play it again`);
    played = await pictures.playNextStep(`${file} step ${step}, played again`);
    found = frameProblems(played.before, played.frames, played.after);
    problems.push(...found.problems.map((problem) => `${problem} (play ${play})`));
  }
  const unjudged = problems.length ? [] : found.unjudged.map((move) => `${move}: frames too far apart, ${PLAYS} times, to tell a jump from a move`);
  return { played, active, problems: [...problems, ...unjudged] };
};

/**
 * Steps `file` to its end, reading the canvas at every animation frame while each step plays. Returns what's wrong
 * at each step, and how many steps moved anything.
 */
const playEveryStep = async (pictures: DebuggerPictures, file: string) => {
  const problems: string[] = [];
  let moves = 0;
  let before: RawCanvas | undefined;
  for (let step = 1; step <= MAX_STEPS; step++) {
    const { played, active, problems: found } = await playStep(pictures, file, step, before);
    before = played.after;
    moves += played.frames.some(({ canvas }) => JSON.stringify(canvas) !== JSON.stringify(played.after)) ? 1 : 0;
    if (found.length) problems.push(`step ${step}, ${describeLine(file, played.line)}: ${found.join('; ')}`);
    if (!active) break;
  }
  return { problems, moves };
};

test.describe('what the debugger draws while a step plays', () => {
  // A tree whose nodes move (rotate.c), and a list where a node is put in the middle, one is left out and
  // freed, and the rest move along (list_middle.c).
  for (const file of ['rotate.c', 'list_middle.c']) {
    test(`${file}: a node on both sides of a step never fades or jumps, and no node shows before its step`, async ({ debuggerPage }) => {
      test.setTimeout(180_000);
      const pictures = new DebuggerPictures(debuggerPage, FRAMES_SPEED);
      await pictures.open({ file });
      const { problems, moves } = await playEveryStep(pictures, file);
      expect(moves, `${file}: steps during which something on the canvas moved, so the frames saw motion`).toBeGreaterThan(5);
      expect(problems, `${file}, read at every animation frame while each step played, at ${FRAMES_SPEED}x real time:${lines(problems)}\n`).toEqual([]);
      expect(debuggerPage.consoleErrors(), `${file} stepped to its end: errors the page logged or threw`).toEqual([]);
    });
  }
});
