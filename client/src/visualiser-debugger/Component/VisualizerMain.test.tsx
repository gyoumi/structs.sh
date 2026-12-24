// @vitest-environment jsdom
import '@/test/setup';
import { act, render, waitFor } from '@testing-library/react';
import { MotionGlobalConfig } from 'framer-motion';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { stubSvgLayout } from '@/test/svgLayout';
import { ThemeContext } from '../Contexts/ThemeContexts';
import { useFrontendStateStore } from '../Store/frontendStateStore';
import { useGlobalStore } from '../Store/globalStateStore';
import {
  type BinaryTreeAnnotation,
  DataStructureType,
  type UserAnnotation,
} from '../Types/annotationType';
import type { ProgramState } from '../Types/programState';
import type { DrawnTrees } from './Visualizer/Trees/drawTrees';
import STATES from './Visualizer/__tests__/recordedStates.json';
import VisualizerMain from './VisualizerMain';

// The debugger's canvas with trees (docs/structs-compiler.md, section 11, "How
// it's drawn"): TreeLayer is a <g> at scale 2, first in the <svg>, starting
// with a <defs>; the view is centred on the box around every node, of trees
// and lists; arrowheads survive a list pointer's <defs> going; and the
// debugger's light or dark mode colours the tree. The steps are recordings of
// e2e/programs (Visualizer/__tests__/recordedStates.json), parsed with the
// roles each struct has by default.

stubSvgLayout();
const initialGlobal = useGlobalStore.getState();
const initialFrontend = useFrontendStateStore.getState();
beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true;
});
afterEach(() => {
  useGlobalStore.setState(initialGlobal, true);
  useFrontendStateStore.setState(initialFrontend, true);
});
afterAll(() => {
  MotionGlobalConfig.skipAnimations = false;
});

const states = STATES as unknown as Record<string, ProgramState>;

const TNODE_AS_TREE: BinaryTreeAnnotation = {
  typeName: 'struct tnode',
  type: DataStructureType.BinaryTree,
  value: { name: 'key', typeName: 'int', isChar: false },
  left: { name: 'left', typeName: 'struct tnode *', isChar: false },
  right: { name: 'right', typeName: 'struct tnode *', isChar: false },
};

const TREE_AND_LIST: UserAnnotation = {
  typeAnnotation: {
    'struct tnode': TNODE_AS_TREE,
    'struct lnode': {
      typeName: 'struct lnode',
      type: DataStructureType.LinkedList,
      value: { name: 'value', typeName: 'int' },
      next: { name: 'next', typeName: 'struct lnode *' },
    },
  },
  stackAnnotation: {},
};

const LIST_ONLY: UserAnnotation = {
  typeAnnotation: {
    'struct node': {
      typeName: 'struct node',
      type: DataStructureType.LinkedList,
      value: { name: 'value', typeName: 'int' },
      next: { name: 'next', typeName: 'struct node *' },
    },
  },
  stackAnnotation: {},
};

type Graph = { nodes: { x: number; y: number }[]; trees?: DrawnTrees };

/** tree_and_list.c's step with every struct tnode's left and right set to NULL: the tree's nodes with no edges. */
const unlinked = (state: ProgramState): ProgramState => ({
  ...state,
  heap: Object.fromEntries(
    Object.entries(state.heap).map(([key, entry]) => [
      key,
      entry.typeName !== 'struct tnode'
        ? entry
        : {
            ...entry,
            value: {
              ...(entry.value as object),
              left: { typeName: 'struct tnode *', value: '0x0' },
              right: { typeName: 'struct tnode *', value: '0x0' },
            },
          },
    ])
  ),
});

/** Puts the steps on the timeline, parsed as the page parses them, and shows step `index`. */
const showSteps = (
  steps: (string | ProgramState)[],
  annotation: UserAnnotation,
  index = steps.length - 1
) => {
  useGlobalStore.setState((state) => ({
    visualizer: { ...state.visualizer, userAnnotation: annotation },
  }));
  const { parser } = useGlobalStore.getState().visualizer;
  const timeline = steps
    .map((each) => (typeof each === 'string' ? states[each] : each))
    .map((programState) => ({
      programState,
      frontendState: parser.parseState(programState, annotation),
    }));
  useFrontendStateStore.setState({ states: timeline, currentIndex: index, isActive: true });
  return timeline.map(({ frontendState }) => frontendState as unknown as Graph);
};

const page = (darkMode = false) => (
  <ThemeContext.Provider value={{ darkMode, toggleDarkMode: () => {} }}>
    <VisualizerMain />
  </ThemeContext.Provider>
);

const canvas = (container: HTMLElement) => {
  const svg = container.querySelector('svg');
  if (!svg) throw new Error('VisualizerMain drew no <svg>');
  return svg;
};

const viewCentre = (container: HTMLElement) => {
  const [x, y, width, height] = (canvas(container).getAttribute('viewBox') ?? '')
    .split(/[\s,]+/)
    .map(Number);
  return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
};

/** The tree layer: the first element in the <svg>. */
const treeLayer = (container: HTMLElement) => canvas(container).firstElementChild;

const treeLabels = (container: HTMLElement) =>
  [...(treeLayer(container)?.querySelectorAll('text') ?? [])].map((t) => t.textContent ?? '');

describe('the tree layer', () => {
  it('is a <g> at scale 2, first in the <svg>, starting with a <defs>, holding the tree', async () => {
    showSteps(['tree_and_list.c:41'], TREE_AND_LIST);
    const { container } = render(page());
    const layer = treeLayer(container);
    expect(
      [layer?.tagName.toLowerCase(), layer?.firstElementChild?.tagName.toLowerCase()],
      'tree_and_list.c line 41 on the debugger’s canvas: the first element in the <svg>, and its first child'
    ).toEqual(['g', 'defs']);
    expect(
      layer?.getAttribute('transform') ?? '(no transform attribute)',
      'tree_and_list.c line 41: the tree layer’s transform, a scale of 2'
    ).toMatch(/scale\(2(,\s*2)?\)|matrix\(2[\s,]+0[\s,]+0[\s,]+2[\s,]+0[\s,]+0\)/);
    await waitFor(() =>
      expect(
        treeLabels(container),
        'tree_and_list.c line 41: the labels in the tree layer'
      ).toEqual(expect.arrayContaining(['10', '20', '30', 'root']))
    );
  });

  it('keeps its arrowheads when a list pointer, with its own <defs>, goes', async () => {
    showSteps(
      [unlinked(states['tree_and_list.c:41']), 'tree_and_list.c:41', 'tree_and_list.c:37'],
      TREE_AND_LIST,
      0
    );
    const { container } = render(page());
    const visibleLabels = () =>
      [...container.querySelectorAll('svg text')].map((t) => t.textContent ?? '');
    await waitFor(() =>
      expect(
        visibleLabels(),
        'tree_and_list.c line 41 with the tree’s links cleared: the tree’s nodes and the list pointer `list` are drawn'
      ).toEqual(expect.arrayContaining(['10', '20', '30', 'list']))
    );
    await act(async () => useFrontendStateStore.getState().jumpToState(1));
    await waitFor(() =>
      expect(
        [...(treeLayer(container)?.querySelectorAll('line') ?? [])].filter(
          (line) => Number(line.getAttribute('opacity') ?? 1) > 0
        ).length,
        'tree_and_list.c line 41: the tree’s two edges are drawn, while the list pointer is'
      ).toBe(2)
    );
    await act(async () => useFrontendStateStore.getState().jumpToState(2));
    await waitFor(() =>
      expect(
        visibleLabels().filter((t) => t === 'list'),
        'tree_and_list.c, from line 41 to line 37: the list pointer `list` is gone'
      ).toEqual([])
    );
    const missing = [...(treeLayer(container)?.querySelectorAll('line') ?? [])]
      .filter((line) => Number(line.getAttribute('opacity') ?? 1) > 0)
      .map((line) => line.getAttribute('marker-end') ?? '(no marker-end)')
      .filter((marker) => {
        const id = /url\(#([^)]+)\)/.exec(marker)?.[1];
        return !id || container.ownerDocument.getElementById(id) === null;
      });
    expect(
      missing,
      'tree_and_list.c: line 41 with the tree’s links cleared, then line 41 (the tree’s edges first drawn while the list pointer’s <defs> is on the page), then line 37 (the pointer gone): marker-end of each visible tree edge whose arrowhead isn’t in the document. svg.js puts arrowheads in the first <defs> of the <svg>, so the tree layer starts with its own'
    ).toEqual([]);
  });
});

describe('the view’s centre', () => {
  it('with only a list, is the average of the list’s nodes, as today', async () => {
    const [graph] = showSteps(['linked_list.c:20'], LIST_ONLY);
    const average = {
      x: Math.round(graph.nodes.reduce((sum, { x }) => sum + x, 0) / graph.nodes.length),
      y: Math.round(graph.nodes.reduce((sum, { y }) => sum + y, 0) / graph.nodes.length),
    };
    const { container } = render(page());
    await waitFor(() =>
      expect(
        viewCentre(container),
        'linked_list.c line 20, the list 1 -> 2 -> 3: the centre of the <svg>’s viewBox'
      ).toEqual(average)
    );
  });

  it('with a tree and a list, is the middle of the box around every node', async () => {
    const [graph] = showSteps(['tree_and_list.c:41'], TREE_AND_LIST);
    const places = [
      ...(graph.trees?.nodes ?? []).map(({ x, y }) => ({ x: 2 * x, y: 2 * y })),
      ...graph.nodes.map(({ x, y }) => ({ x, y })),
    ];
    const middle = (axis: 'x' | 'y') =>
      Math.round(
        (Math.min(...places.map((p) => p[axis])) + Math.max(...places.map((p) => p[axis]))) / 2
      );
    const expected = { x: middle('x'), y: middle('y') };
    const average = Math.round(places.reduce((sum, { x }) => sum + x, 0) / places.length);
    expect(average, 'precondition: the nodes’ average x differs from the box’s middle').not.toBe(
      expected.x
    );
    const { container } = render(page());
    await waitFor(() =>
      expect(
        viewCentre(container),
        `tree_and_list.c line 41, the tree 20 (10, 30) at twice drawTrees’ places (the layer’s scale) and the list 1 -> 2 -> 3: the centre of the viewBox. Nodes on the page: ${JSON.stringify(places)}`
      ).toEqual(expected)
    );
  });
});

describe('the debugger’s mode', () => {
  const colours = (container: HTMLElement) => {
    const circle = treeLayer(container)?.querySelector('circle');
    return {
      fill: circle?.getAttribute('fill')?.toUpperCase(),
      stroke: circle?.getAttribute('stroke')?.toUpperCase(),
    };
  };

  it('colours the tree, and a change redraws it in the new colours with no motion', async () => {
    showSteps(['tree_and_list.c:41'], TREE_AND_LIST);
    const { container, rerender } = render(page(true));
    const dark = { fill: canvasThemes.dark.nodeFill, stroke: canvasThemes.dark.ink };
    await waitFor(() =>
      expect(
        colours(container),
        'tree_and_list.c line 41 in dark mode: a tree node’s fill and stroke'
      ).toEqual(dark)
    );
    await act(async () => rerender(page(false)));
    expect(
      colours(container),
      'tree_and_list.c line 41, switched from dark mode to light: right after the switch, with no motion, a tree node’s fill and stroke'
    ).toEqual({ fill: canvasThemes.light.nodeFill, stroke: canvasThemes.light.ink });
  });
});
