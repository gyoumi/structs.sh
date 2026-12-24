import type { LayerDrawn, Places } from './debugger-picture';
import type { ShownStep } from './debugger-pictures';
import type { RecordedStep } from './debugger-steps-files';
import { describeLine } from './gdb-recording';

/**
 * What differs between a step as recorded and as the debugger shows it now, in words, so a failure says what's
 * wrong without anyone opening the test or the recording.
 */

const EMPTY: LayerDrawn = { nodes: [], arrows: [], names: [] };

/** The items of `a` that `b` doesn't have, counting repeats. */
const minus = (a: string[], b: string[]): string[] => {
  const left = [...b];
  return a.filter((item) => {
    const at = left.indexOf(item);
    if (at === -1) return true;
    left.splice(at, 1);
    return false;
  });
};

const ownerOf = (names: string[]) => new Map(names.map((entry) => entry.split(': ') as [string, string]));

const layerDifferences = (layer: 'tree' | 'list', recorded: LayerDrawn, shown: LayerDrawn): string[] => {
  const out: string[] = [];
  for (const node of minus(recorded.nodes, shown.nodes)) out.push(`the ${layer} is missing node ${node}`);
  for (const node of minus(shown.nodes, recorded.nodes)) out.push(`the ${layer} draws node ${node}, which wasn't recorded`);
  for (const arrow of minus(recorded.arrows, shown.arrows)) out.push(`the ${layer} is missing the arrow ${arrow}`);
  for (const arrow of minus(shown.arrows, recorded.arrows)) out.push(`the ${layer} draws an arrow ${arrow}, which wasn't recorded`);
  const [was, now] = [ownerOf(recorded.names), ownerOf(shown.names)];
  for (const [name, node] of was) {
    if (!now.has(name)) out.push(`the ${layer} doesn't draw the name ${name}, recorded on ${node}`);
    else if (now.get(name) !== node) out.push(`the ${layer} draws the name ${name} on ${now.get(name)}, recorded on ${node}`);
  }
  for (const [name, node] of now) if (!was.has(name)) out.push(`the ${layer} draws the name ${name} on ${node}, which wasn't recorded`);
  const [headless, recordedHeadless] = [shown.noArrowhead ?? [], recorded.noArrowhead ?? []];
  for (const arrow of minus(headless, recordedHeadless)) out.push(`the ${layer}'s arrow ${arrow} has no arrowhead`);
  for (const arrow of minus(recordedHeadless, headless)) out.push(`the ${layer}'s arrow ${arrow} has an arrowhead, recorded with none`);
  return out;
};

const placeDifferences = (recorded: Places, shown: Places): string[] =>
  (['tree', 'list'] as const).flatMap((layer) =>
    Object.entries(recorded[layer] ?? {}).flatMap(([node, [x, y]]) => {
      const now = shown[layer]?.[node];
      if (!now || (now[0] === x && now[1] === y)) return [];
      return [`${layer} node ${node} is at (${now[0]}, ${now[1]}), recorded at (${x}, ${y})`];
    }),
  );

/** Every difference between `recorded` and `shown`, in words; empty when they match. */
export const stepDifferences = (program: string, recorded: RecordedStep, shown: ShownStep): string[] => [
  ...(recorded.line === shown.line ? [] : [`the editor highlights ${describeLine(program, shown.line)}, recorded ${describeLine(program, recorded.line)}`]),
  ...layerDifferences('tree', recorded.drawn.tree ?? EMPTY, shown.drawn.tree ?? EMPTY),
  ...layerDifferences('list', recorded.drawn.list ?? EMPTY, shown.drawn.list ?? EMPTY),
  ...(recorded.places === null ? [] : placeDifferences(recorded.places, shown.places)),
  ...(shown.fading ? [`still part way through a fade once nothing moved: ${shown.fading.join(', ')}`] : []),
];

/**
 * Each step of `shown` that differs from the recording, as `step 3 of 18, line 9 \`...\`: <differences>`; and a
 * line for any step one has and the other hasn't.
 */
export const runDifferences = (program: string, recorded: RecordedStep[], shown: ShownStep[], stepNumbers?: number[]): string[] => {
  const out: string[] = [];
  shown.forEach((step, i) => {
    const number = stepNumbers?.[i] ?? i + 1;
    const expected = recorded[number - 1];
    const where = `step ${number} of ${recorded.length}, ${describeLine(program, expected?.line ?? step.line)}`;
    if (!expected) return void out.push(`${where}: shown, but the recording ends at step ${recorded.length}`);
    const differences = stepDifferences(program, expected, step);
    if (differences.length) out.push(`${where}: ${differences.join('; ')}`);
  });
  return out;
};
