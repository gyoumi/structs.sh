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

/** `name: node` as its two parts. */
const split = (entry: string) => {
  const at = entry.indexOf(': ');
  return { name: entry.slice(0, at), node: entry.slice(at + 2) };
};

/**
 * The names drawn differently, compared as a multiset of `name: node` so a name drawn twice, or once too often,
 * counts: a missing entry and an extra one with the same name read as that name drawn on another node.
 */
const nameDifferences = (layer: string, recorded: string[], shown: string[]): string[] => {
  const missing = minus(recorded, shown).map(split);
  const extra = minus(shown, recorded).map(split);
  const out: string[] = [];
  for (const { name, node } of missing) {
    const moved = extra.findIndex((each) => each.name === name);
    if (moved === -1) out.push(`the ${layer} doesn't draw the name ${name}, recorded on ${node}`);
    else out.push(`the ${layer} draws the name ${name} on ${extra.splice(moved, 1)[0].node}, recorded on ${node}`);
  }
  for (const { name, node } of extra) out.push(`the ${layer} draws the name ${name} on ${node}, which wasn't recorded`);
  return out;
};

const layerDifferences = (layer: 'tree' | 'list', recorded: LayerDrawn, shown: LayerDrawn): string[] => {
  const out: string[] = [];
  for (const node of minus(recorded.nodes, shown.nodes)) out.push(`the ${layer} is missing node ${node}`);
  for (const node of minus(shown.nodes, recorded.nodes)) out.push(`the ${layer} draws node ${node}, which wasn't recorded`);
  for (const arrow of minus(recorded.arrows, shown.arrows)) out.push(`the ${layer} is missing the arrow ${arrow}`);
  for (const arrow of minus(shown.arrows, recorded.arrows)) out.push(`the ${layer} draws an arrow ${arrow}, which wasn't recorded`);
  out.push(...nameDifferences(layer, recorded.names, shown.names));
  const [headless, recordedHeadless] = [shown.noArrowhead ?? [], recorded.noArrowhead ?? []];
  for (const arrow of minus(headless, recordedHeadless)) out.push(`the ${layer}'s arrow ${arrow} has no arrowhead`);
  for (const arrow of minus(recordedHeadless, headless)) out.push(`the ${layer}'s arrow ${arrow} has an arrowhead, recorded with none`);
  const [faults, recordedFaults] = [shown.nameFaults ?? [], recorded.nameFaults ?? []];
  for (const fault of minus(faults, recordedFaults)) out.push(`the ${layer}'s name ${fault}`);
  for (const fault of minus(recordedFaults, faults)) out.push(`the ${layer}'s name ${fault} was recorded, but it's drawn right now`);
  return out;
};

/**
 * Each node's place as recorded and as shown, allowing 1 unit either way: places are rounded to whole units, and a
 * centre at .5 (two_lists.c's node 3 at y 162.5) can round either way.
 */
const placeDifferences = (recorded: Places, shown: Places): string[] =>
  (['tree', 'list'] as const).flatMap((layer) =>
    Object.entries(recorded[layer] ?? {}).flatMap(([node, [x, y]]) => {
      const now = shown[layer]?.[node];
      if (!now || (Math.abs(now[0] - x) <= 1 && Math.abs(now[1] - y) <= 1)) return [];
      return [`${layer} node ${node} is at (${now[0]}, ${now[1]}), recorded at (${x}, ${y})`];
    }),
  );

/** Every difference between `recorded` and `shown`, in words; empty when they match. */
export const stepDifferences = (program: string, recorded: RecordedStep, shown: ShownStep): string[] => [
  ...(recorded.line === shown.line ? [] : [`the editor highlights ${describeLine(program, shown.line)}, recorded ${describeLine(program, recorded.line)}`]),
  ...layerDifferences('tree', recorded.drawn.tree ?? EMPTY, shown.drawn.tree ?? EMPTY),
  ...layerDifferences('list', recorded.drawn.list ?? EMPTY, shown.drawn.list ?? EMPTY),
  ...placeDifferences(recorded.places, shown.places),
  ...(shown.fading ? [`still part way through a fade once nothing moved: ${shown.fading.join(', ')}`] : []),
];

/**
 * Each step of `shown` that differs from the recording, as `step 3 of 18, line 9 \`...\`: <differences>`; a line
 * for each step shown that the recording hasn't; and, when `shown` is the whole run from step 1 (no `stepNumbers`),
 * a line for the recorded steps it stopped short of.
 */
export const runDifferences = (program: string, recorded: RecordedStep[], shown: ShownStep[], stepNumbers?: number[]): string[] => {
  const out: string[] = [];
  if (!stepNumbers && shown.length < recorded.length) {
    out.push(`steps ${shown.length + 1} to ${recorded.length} of ${recorded.length} are recorded, but the run ended after step ${shown.length}`);
  }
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
