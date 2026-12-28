import { test, expect } from '../support/visualiser-test';
import { browserFor, describeMotionCase, MOTION_CASES } from '../support/motion-cases';
import { motionOf, motionProblems, recordedMotions } from '../support/motion-files';
import { asDrawnHere } from '../support/motion-markers';
import { playMotion } from '../support/motion-recording';

/**
 * What the binary search tree, AVL tree, linked list, sorting, heap and hash table pages show part of the way through a step. The
 * other specs and visualiser-parity.spec.ts read each step once it has settled, so they can't see a node that moves too late, an
 * edge that slides in where it should fade, or a step that takes longer than it did. Here each case is moved through
 * with the progress slider, forwards and back, about four places to a step, and everything visible is compared with
 * e2e/fixtures/visualiser-motion/. Some cases are several operations on one page, in both themes, and some are on a phone. The slider is a
 * share of the whole run, so a run that is slower by the same factor throughout is not noticed. The recordings of separate
 * chaining, and of a switch of strategy, are of other pages, which differ in the few ways motion-markers.ts and
 * motion-switches.ts give.
 */

test.describe('every case moves as recorded', () => {
  for (const c of MOTION_CASES) {
    test.describe(`on a ${c.screen} in the ${c.theme} theme`, () => {
      test.use(browserFor(c));

      test(`${c.topic}/${c.name}`, async ({ page }) => {
        test.setTimeout(300_000);
        const context = describeMotionCase(c);
        const recording = motionOf(c, context);
        expect(recording.case, `${context}: the recording should be of this case as motion-cases.ts lists it now`).toEqual(c);
        expect(motionProblems(c, asDrawnHere(c, recording.runs), await playMotion(page, c, context)), `${context}: every place read should show what was recorded; received the first places that don't`).toEqual([]);
      });
    });
  }
});

test('every recording in e2e/fixtures/visualiser-motion is of a case in motion-cases.ts', () => {
  const cases = new Set(MOTION_CASES.map(({ topic, name }) => `${topic}/${name}`));
  expect(recordedMotions().filter((recorded) => !cases.has(recorded)), 'each recording (as <topic>/<case>) should belong to a case; one removed or renamed leaves its old recording behind').toEqual([]);
});
