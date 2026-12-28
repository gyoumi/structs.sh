// @vitest-environment jsdom
import '@/test/setup';
import { act, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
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
import type { FrontendState } from '../Types/frontendType';
import type { ProgramState } from '../Types/programState';
import STATES from './Visualizer/__tests__/recordedStates.json';
import VisualizerMain from './VisualizerMain';

// The debugger's canvas with trees and lists (docs/structs-compiler.md,
// sections 11 & 18): #debugger-trees-canvas and #debugger-lists-canvas are
// <g> layers at scale 2 starting with <defs>; the view is centred on the
// bounding box around every drawn node across both layers (scaled by 2);
// arrowheads survive list pointers disappearing; and light/dark mode colours
// both layers immediately with no motion.

stubSvgLayout({ groups: true });
const initialGlobal = useGlobalStore.getState();

afterEach(() => {
  useFrontendStateStore.getState().resetTimeline();
  useGlobalStore.setState(initialGlobal, true);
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
      value: { name: 'value', typeName: 'int', isChar: false },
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
      value: { name: 'value', typeName: 'int', isChar: false },
      next: { name: 'next', typeName: 'struct node *' },
    },
  },
  stackAnnotation: {},
};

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

/** Puts the steps on the timeline via the store API and shows step `index`. */
const showSteps = (
  steps: (string | ProgramState)[],
  annotation: UserAnnotation,
  index = steps.length - 1
): FrontendState | undefined => {
  useFrontendStateStore.getState().resetTimeline();
  useGlobalStore.getState().updateUserAnnotation(annotation);
  steps
    .map((each) => (typeof each === 'string' ? states[each] : each))
    .forEach((programState) => {
      useFrontendStateStore.getState().pushStep(programState, annotation);
    });
  useFrontendStateStore.getState().setActive(true);
  useFrontendStateStore.getState().jumpToState(index);
  return useFrontendStateStore.getState().getCurrentStep().frontendState;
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

const treeLayer = (container: HTMLElement) =>
  canvas(container).querySelector('#debugger-trees-canvas');

const listLayer = (container: HTMLElement) =>
  canvas(container).querySelector('#debugger-lists-canvas');

const labelsIn = (layer: Element | null) =>
  [...(layer?.querySelectorAll('text') ?? [])]
    .filter((t) => Number(t.getAttribute('opacity') ?? 1) > 0)
    .map((t) => t.textContent ?? '');

const SCALE_TWO = /scale\(2(,\s*2)?\)|matrix\(2[\s,]+0[\s,]+0[\s,]+2[\s,]+0[\s,]+0\)/;

describe('the tree and list layers', () => {
  it('renders #debugger-trees-canvas and #debugger-lists-canvas at scale 2 with <defs>, holding the tree and list', async () => {
    showSteps(['tree_and_list.c:41'], TREE_AND_LIST);
    const { container } = render(page());
    const trees = treeLayer(container);
    const lists = listLayer(container);

    expect(
      {
        treeTag: trees?.tagName.toLowerCase(),
        treeFirstChild: trees?.firstElementChild?.tagName.toLowerCase(),
        listTag: lists?.tagName.toLowerCase(),
        listFirstChild: lists?.firstElementChild?.tagName.toLowerCase(),
      },
      'tree_and_list.c line 41: both #debugger-trees-canvas and #debugger-lists-canvas are <g> layers starting with <defs>'
    ).toEqual({
      treeTag: 'g',
      treeFirstChild: 'defs',
      listTag: 'g',
      listFirstChild: 'defs',
    });

    expect(
      trees?.getAttribute('transform') ?? '(no transform attribute)',
      'tree_and_list.c line 41: #debugger-trees-canvas transform is scale(2)'
    ).toMatch(SCALE_TWO);
    expect(
      lists?.getAttribute('transform') ?? '(no transform attribute)',
      'tree_and_list.c line 41: #debugger-lists-canvas transform is scale(2)'
    ).toMatch(SCALE_TWO);

    await waitFor(() => {
      expect(
        labelsIn(trees),
        'tree_and_list.c line 41: visible labels in #debugger-trees-canvas'
      ).toEqual(expect.arrayContaining(['10', '20', '30', 'root']));
      expect(
        labelsIn(lists),
        'tree_and_list.c line 41: visible labels in #debugger-lists-canvas'
      ).toEqual(expect.arrayContaining(['1', '2', '3', 'list']));
      expect(
        lists?.querySelectorAll('g[data-pointer-marker="true"]').length,
        'tree_and_list.c line 41: pointer marker triangle in #debugger-lists-canvas for `list`'
      ).toBe(1);
    });
  });

  it('keeps tree arrowheads intact when the list layer’s nodes and pointer marker disappear', async () => {
    showSteps(
      [unlinked(states['tree_and_list.c:41']), 'tree_and_list.c:41', 'tree_and_list.c:37'],
      TREE_AND_LIST,
      0
    );
    const { container } = render(page());

    await waitFor(() => {
      expect(
        labelsIn(treeLayer(container)),
        'tree_and_list.c line 41 unlinked: tree nodes drawn'
      ).toEqual(expect.arrayContaining(['10', '20', '30']));
      expect(
        labelsIn(listLayer(container)),
        'tree_and_list.c line 41 unlinked: list pointer `list` drawn in #debugger-lists-canvas'
      ).toEqual(expect.arrayContaining(['1', '2', '3', 'list']));
    });

    await act(async () => useFrontendStateStore.getState().jumpToState(1));
    await waitFor(() =>
      expect(
        [...(treeLayer(container)?.querySelectorAll('line') ?? [])].filter(
          (line) => Number(line.getAttribute('opacity') ?? 1) > 0
        ).length,
        'tree_and_list.c line 41: the tree’s two edges are drawn alongside the list'
      ).toBe(2)
    );

    await act(async () => useFrontendStateStore.getState().jumpToState(2));
    await waitFor(() =>
      expect(
        labelsIn(listLayer(container)),
        'tree_and_list.c line 37: list nodes and pointer `list` are gone'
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
      'tree_and_list.c after list disappears: every visible tree edge’s marker-end arrowhead remains in the document'
    ).toEqual([]);
  });
});

describe('the view’s centre', () => {
  const boxMiddle = (places: { x: number; y: number }[]) => ({
    x: Math.round((Math.min(...places.map((p) => p.x)) + Math.max(...places.map((p) => p.x))) / 2),
    y: Math.round((Math.min(...places.map((p) => p.y)) + Math.max(...places.map((p) => p.y))) / 2),
  });

  it('with only a list, is the middle of the bounding box of the list’s nodes scaled by 2', async () => {
    const graph = showSteps(['linked_list.c:20'], LIST_ONLY);
    const places = (graph?.lists?.nodes ?? []).map(({ x, y }) => ({ x: 2 * x, y: 2 * y }));
    const expected = boxMiddle(places);
    const { container } = render(page());
    await waitFor(() =>
      expect(
        viewCentre(container),
        `linked_list.c line 20, the list 1 -> 2 -> 3 at scale 2: viewBox centre. Scaled nodes: ${JSON.stringify(places)}`
      ).toEqual(expected)
    );
  });

  it('with a tree and a list, is the middle of the bounding box around every node across both layers', async () => {
    const graph = showSteps(['tree_and_list.c:41'], TREE_AND_LIST);
    const places = [
      ...(graph?.trees?.nodes ?? []).map(({ x, y }) => ({ x: 2 * x, y: 2 * y })),
      ...(graph?.lists?.nodes ?? []).map(({ x, y }) => ({ x: 2 * x, y: 2 * y })),
    ];
    const expected = boxMiddle(places);
    const { container } = render(page());
    await waitFor(() =>
      expect(
        viewCentre(container),
        `tree_and_list.c line 41, tree 20 (10, 30) and list 1 -> 2 -> 3 both at scale 2: viewBox centre. Scaled nodes: ${JSON.stringify(places)}`
      ).toEqual(expected)
    );
  });
});

describe('the debugger’s mode', () => {
  const coloursIn = (layer: Element | null) => {
    const circle = layer?.querySelector('circle');
    return {
      fill: circle?.getAttribute('fill')?.toUpperCase(),
      stroke: circle?.getAttribute('stroke')?.toUpperCase(),
    };
  };

  it('colours both the tree and list layers, and a mode change redraws both immediately with no motion', async () => {
    showSteps(['tree_and_list.c:41'], TREE_AND_LIST);
    const { container, rerender } = render(page(true));
    const dark = {
      fill: canvasThemes.dark.nodeFill.toUpperCase(),
      stroke: canvasThemes.dark.ink.toUpperCase(),
    };
    const light = {
      fill: canvasThemes.light.nodeFill.toUpperCase(),
      stroke: canvasThemes.light.ink.toUpperCase(),
    };

    await waitFor(() =>
      expect(
        {
          tree: coloursIn(treeLayer(container)),
          list: coloursIn(listLayer(container)),
        },
        'tree_and_list.c line 41 in dark mode: tree and list node fill and stroke'
      ).toEqual({ tree: dark, list: dark })
    );

    await act(async () => rerender(page(false)));
    expect(
      {
        tree: coloursIn(treeLayer(container)),
        list: coloursIn(listLayer(container)),
      },
      'tree_and_list.c line 41 switched from dark mode to light: immediately after the switch, both layers redraw in light colours'
    ).toEqual({ tree: light, list: light });
  });
});
