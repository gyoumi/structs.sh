import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { toProgramState } from '@/Services/debugger/formatRecording';
import { CLANG_TIMEOUT, record } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { DataStructureType } from '@/visualiser-debugger/Types/annotationType';
import { faultsOf, listNodesOf } from './__tests__/listProperties';
import {
  describeState,
  drawSteps,
  e2eProgram,
  type Lists,
  type Recorded,
  recorded,
} from './__tests__/listsTestKit';

// drawLists at every step of every program in e2e/programs that has a list
// and compiles (docs/structs-compiler.md, section 17), recorded for real here
// and drawn in order, each step from the drawing of the step before.
//
// Each step must keep section 17's promises, and draw the same nodes, arrows
// and names as the 5a recordings' `list` layer (e2e/fixtures/debugger-steps/,
// section 13): made by e2e/record-debugger/debugger-steps.spec.ts from the
// debugger's canvas on 24 December 2026 and checked by hand against the C.
// The recordings name a node by its label, and two nodes with one label `2#1`
// and `2#2` by where the old layout put them, so nodes with one label may be
// matched either way round. A list of chars would show letters now, not
// numbers, but no recording has one. A label in a recording is what the page
// writes, and drawLists gives the whole label, so a program with a value too
// long for its node can't be compared that way. Programs with no recording are
// in BY_HAND instead, with what the C says is drawn at chosen lines.

const PROGRAMS = new URL('../../../../../../e2e/programs/', import.meta.url);
const RECORDINGS = new URL('../../../../../../e2e/fixtures/debugger-steps/', import.meta.url);
/** What the recordings typed, by program (see each recording's `about.input`). */
const INPUT: Record<string, string> = { 'read_input.c': '4\n2\n6\n' };

type Layer = { nodes: string[]; arrows: string[]; names: string[] };
/** What's drawn at chosen lines of the programs with no recording, worked out from the C. */
const BY_HAND: Record<string, { line: number; when: string; layer: Layer }[]> = {
  'circular_list.c': [
    {
      line: 21,
      when: '1 -> 2 -> 3 not closed yet, beside 8',
      layer: {
        nodes: ['1', '2', '3', '8'],
        arrows: ['1 -> 2', '2 -> 3'],
        names: ['list: 1', 'last: 3', 'alone: 8'],
      },
    },
    {
      line: 24,
      when: '3 -> 1 closes the circle, and curr is on 3',
      layer: {
        nodes: ['1', '2', '3', '8'],
        arrows: ['1 -> 2', '2 -> 3', '3 -> 1'],
        names: ['list: 1', 'last: 3', 'curr: 3', 'alone: 8'],
      },
    },
    {
      line: 26,
      when: 'curr is back on 1, and 8 points at itself',
      layer: {
        nodes: ['1', '2', '3', '8'],
        arrows: ['1 -> 2', '2 -> 3', '3 -> 1', '8 -> 8'],
        names: ['list: 1', 'last: 3', 'curr: 1', 'alone: 8'],
      },
    },
  ],
  'long_list.c': [
    {
      line: 18,
      when: 'three nodes prepended, so 3 is first',
      layer: {
        nodes: ['1', '2', '3'],
        arrows: ['3 -> 2', '2 -> 1'],
        names: ['list: 3'],
      },
    },
    {
      line: 20,
      when: 'six more prepended, so 9 is first',
      layer: {
        nodes: ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
        arrows: ['9 -> 8', '8 -> 7', '7 -> 6', '6 -> 5', '5 -> 4', '4 -> 3', '3 -> 2', '2 -> 1'],
        names: ['list: 9'],
      },
    },
  ],
  'long_values.c': [
    {
      line: 27,
      when: 'four ints prepended, and a struct reading holding 1.0 / 3, each label whole',
      layer: {
        nodes: ['-2147483647', '5123456', '999999', '1000', '0.3333333333333333'],
        arrows: ['-2147483647 -> 5123456', '5123456 -> 999999', '999999 -> 1000'],
        names: ['list: -2147483647', 'readings: 0.3333333333333333'],
      },
    },
  ],
  'zero_value.c': [
    {
      line: 10,
      when: 'in the first prepend, n just malloc’d, its value never written',
      layer: { nodes: ['??'], arrows: [], names: ['n: ??'] },
    },
    {
      line: 19,
      when: 'the list is -3 -> 0 -> 7, the 0 written',
      layer: { nodes: ['-3', '0', '7'], arrows: ['-3 -> 0', '0 -> 7'], names: ['list: -3'] },
    },
    {
      line: 20,
      when: '-3 is now 0 too',
      layer: {
        nodes: ['0#1', '0#2', '7'],
        arrows: ['0#1 -> 0#2', '0#2 -> 7'],
        names: ['list: 0#1'],
      },
    },
  ],
};

type Recorded5a = { steps: { line: number; drawn: 'as before' | { list?: Layer } }[] };

/** The recording's list layer at each step, with nothing drawn as empty. */
const listLayers = (file: string): { line: number; list: Layer }[] | null => {
  let recording: Recorded5a;
  try {
    recording = JSON.parse(readFileSync(new URL(file, RECORDINGS), 'utf8'));
  } catch {
    return null;
  }
  let last: Layer = { nodes: [], arrows: [], names: [] };
  return recording.steps.map(({ line, drawn }) => {
    if (drawn !== 'as before') last = drawn.list ?? { nodes: [], arrows: [], names: [] };
    return { line, list: last };
  });
};

const labelOfId = (id: string) => id.replace(/#\d+$/, '');

/** Every way to give each drawn node a recording id with its label. */
const matchings = (
  nodes: NonNullable<Lists>['nodes'],
  ids: string[],
  given: Map<string, string> = new Map()
): Map<string, string>[] => {
  if (nodes.length === 0) return [given];
  const [{ key, label }, ...rest] = nodes;
  const used = new Set(given.values());
  return ids
    .filter((id) => !used.has(id) && labelOfId(id) === label)
    .flatMap((id) => matchings(rest, ids, new Map([...given, [key, id]])));
};

/** drawLists' drawing in the recording's terms, with nodes named by `ids`. */
const asLayer = (lists: NonNullable<Lists>, ids: Map<string, string>): Layer => ({
  nodes: lists.nodes.map(({ key }) => ids.get(key) ?? key).sort(),
  arrows: lists.arrows
    .map(({ from, to }) => `${ids.get(from) ?? from} -> ${ids.get(to) ?? to}`)
    .sort(),
  names: lists.names
    .flatMap(({ key, names }) => names.map((name) => `${name}: ${ids.get(key) ?? key}`))
    .sort(),
});

/** Null when `lists` draws what `layer` recorded, else the closest it comes. */
const difference = (lists: Lists, layer: Layer): Layer | null => {
  const drawn = lists ?? { nodes: [], arrows: [], names: [] };
  const expected = JSON.stringify({
    ...layer,
    nodes: [...layer.nodes].sort(),
    arrows: [...layer.arrows].sort(),
    names: [...layer.names].sort(),
  });
  const tries = matchings(drawn.nodes, layer.nodes).map((ids) => asLayer(drawn, ids));
  if (tries.some((mine) => JSON.stringify(mine) === expected)) return null;
  const [closest] = tries;
  return closest ?? asLayer(drawn, new Map(drawn.nodes.map(({ key, label }) => [key, label])));
};

const sources = readdirSync(PROGRAMS)
  .filter((file) => file.endsWith('.c'))
  .sort();

/** The program recorded, with the input its recording typed, or why it couldn't be. */
const recordProgram = async (file: string): Promise<Recorded | string> => {
  const source = e2eProgram(file);
  try {
    const program = await recorded(file, source);
    if (!INPUT[file]) return program;
    const recording = await record(file, source, { input: { text: INPUT[file], eof: true } });
    const states = recording.steps.map((step) =>
      toProgramState({ name: file, code: source }, step)
    );
    return { ...program, recording, states };
  } catch (error) {
    return `${file} (doesn't compile: ${String(error).split('\n')[0]})`;
  }
};

const hasList = ({ annotation }: Recorded) =>
  Object.values(annotation.typeAnnotation).some(
    ({ type }) => type === DataStructureType.LinkedList
  );

describe('every step of every program in e2e/programs with a list', () => {
  const programs: Recorded[] = [];
  const skipped: string[] = [];
  beforeAll(async () => {
    const made = await Promise.all(sources.map(recordProgram));
    made.forEach((each) => {
      if (typeof each === 'string') skipped.push(each);
      else if (hasList(each)) programs.push(each);
    });
  }, CLANG_TIMEOUT);

  it('finds the programs with a list', () => {
    expect(
      programs.map(({ name }) => name),
      `programs in e2e/programs whose structs include a list by default (not compiled: ${skipped.join('; ') || 'none'})`
    ).toEqual(
      expect.arrayContaining([
        'append.c',
        'circular.c',
        'list_middle.c',
        'shared_next.c',
        'two_lists.c',
        'read_input.c',
      ])
    );
  });

  it('keeps every promise of section 17 at every step', () => {
    const faults = programs.flatMap((program) =>
      program.states.flatMap((state, index) => {
        const found = faultsOf(state, program.annotation, drawSteps(program)[index]);
        return found.length === 0
          ? []
          : [
              `${program.name}, step ${index + 1} (${describeState(state)}):\n    ${found.join('\n    ')}`,
            ];
      })
    );
    expect(
      faults,
      `Steps of ${programs.map(({ name }) => name).join(', ')} that break a promise: each list node on the heap drawn once; each next that points at a drawn node drawn once as an arrow; no overlaps; no crossing arrows; no arrow through a node; arrows from below right of the centres of the nodes in the rows between, and from 55 below the node they point at, at least 18 left of its centre (17 with seven to ten arrows, 15 with more); and arrows into a node, but the one back to the start of a circle, at 180° then every min(45, 65 / k)°`
    ).toEqual([]);
  });

  it('draws the same nodes, arrows and names as the 5a recordings, at every step', () => {
    const compared = programs.filter(({ name }) => BY_HAND[name] === undefined);
    const differences = compared.flatMap((program) => {
      const layers = listLayers(program.name.replace(/\.c$/, '.json'));
      if (layers === null) return [`${program.name}: no recording in e2e/fixtures/debugger-steps`];
      const lines = program.states.map((s) => s.location.lineNumber).join(' ');
      if (lines !== layers.map(({ line }) => line).join(' ')) {
        return [
          `${program.name}: recorded here, its steps are on lines ${lines}; the recording's are on ${layers.map(({ line }) => line).join(' ')}`,
        ];
      }
      return program.states.flatMap((state, index) => {
        const lists = drawSteps(program)[index];
        const wrong = difference(lists, layers[index].list);
        if (wrong === null) return [];
        return [
          `${program.name}, step ${index + 1} (${describeState(state)}):\n      recorded nodes [${layers[index].list.nodes.join(', ')}] arrows [${layers[index].list.arrows.join(', ')}] names [${layers[index].list.names.join(', ')}]\n      drawn    nodes [${wrong.nodes.join(', ')}] arrows [${wrong.arrows.join(', ')}] names [${wrong.names.join(', ')}]`,
        ];
      });
    });
    expect(
      differences,
      'Steps where drawLists draws other nodes (by label), arrows (from -> to) or names (name: node) than the 5a recording of the debugger’s list layer'
    ).toEqual([]);
  });

  it.each(Object.entries(BY_HAND))('draws %s as its C says, at chosen lines', (file, chosen) => {
    const program = programs.find(({ name }) => name === file);
    if (!program) throw new Error(`${file} wasn't recorded (skipped: ${skipped.join('; ')})`);
    const wrong = chosen.flatMap(({ line, when, layer }) => {
      const index = program.states.findIndex((s) => s.location.lineNumber === line);
      if (index === -1) return [`${file} has no step on line ${line}`];
      const drawn = difference(drawSteps(program)[index], layer);
      return drawn === null
        ? []
        : [
            `line ${line} (${when}): expected ${JSON.stringify(layer)}, drawn ${JSON.stringify(drawn)}`,
          ];
    });
    expect(
      wrong,
      `${file}, the first step on each of lines ${chosen.map(({ line }) => line).join(', ')}: its nodes by their whole label, its arrows and its names`
    ).toEqual([]);
  });

  it('moves nothing while no next, node or name changes', () => {
    let compared = 0;
    const moves = programs.flatMap((program) => {
      const drawn = drawSteps(program);
      const pointers = (index: number) =>
        JSON.stringify([
          listNodesOf(program.states[index], program.annotation).sort((a, b) =>
            a.key.localeCompare(b.key)
          ),
          [...(drawn[index]?.names ?? [])].sort((a, b) => a.key.localeCompare(b.key)),
        ]);
      const places = (index: number) =>
        [...(drawn[index]?.nodes ?? [])]
          .map(({ key, x, y }) => `${key}:${x},${y}`)
          .sort()
          .join(' ');
      return program.states.flatMap((state, index) => {
        if (index === 0 || pointers(index) !== pointers(index - 1)) return [];
        compared += 1;
        if (places(index) === places(index - 1)) return [];
        return [
          `${program.name}, step ${index + 1} (${describeState(state)}):\n      before ${places(index - 1)}\n      now    ${places(index)}`,
        ];
      });
    });
    expect(
      compared,
      'steps with the same nodes, nexts and names as the step before: too few to say much'
    ).toBeGreaterThan(50);
    expect(
      moves,
      `Steps whose list nodes, their nexts and the names drawn are as at the step before, but where a node moved (address:x,y), out of ${compared} such steps. Each step is drawn from the one before, and only pointers and names move anything`
    ).toEqual([]);
  });
});
