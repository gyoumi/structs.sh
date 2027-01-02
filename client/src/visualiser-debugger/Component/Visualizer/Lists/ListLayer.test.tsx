// @vitest-environment jsdom
import '@/test/setup';
import { act, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { stubSvgLayout } from '@/test/svgLayout';
import { canvasThemes } from '@/visualiser/canvasThemes';
import { ThemeContext } from '@/visualiser-debugger/Contexts/ThemeContexts';
import { setCanvasTheme } from '@/visualiser-src/common/canvasTheme';
import type { DrawnLists } from './drawLists';
import { straightArrow } from './listArrows';
import ListLayer, { LIST_SCALE } from './ListLayer';

// ListLayer (docs/structs-compiler.md, section 18): mirrors TreeLayer with
// id="debugger-lists-canvas", LIST_SCALE = 2, prop updates, theme redraws,
// and finish() in useLayoutEffect cleanup while SVG nodes are still attached.

stubSvgLayout({ groups: true });

const oneNodeAt = (x: number, label = '5'): DrawnLists => ({
  nodes: [{ key: '0x1', label, x, y: 25 }],
  arrows: [],
  names: [{ key: '0x1', names: ['head'] }],
});

const twoNodes: DrawnLists = {
  nodes: [
    { key: '0x1', label: '5', x: 100, y: 25 },
    { key: '0x2', label: '9', x: 202, y: 25 },
  ],
  arrows: [{ from: '0x1', to: '0x2', curve: straightArrow({ x: 100, y: 25 }, { x: 202, y: 25 }) }],
  names: [{ key: '0x1', names: ['head'] }],
};

const renderLayer = (lists: DrawnLists | undefined, darkMode = false) => (
  <ThemeContext.Provider value={{ darkMode, toggleDarkMode: () => {} }}>
    <svg>
      <ListLayer lists={lists} />
    </svg>
  </ThemeContext.Provider>
);

afterEach(() => {
  setCanvasTheme();
});

describe('ListLayer', () => {
  it('exports LIST_SCALE = 2 and renders <g id="debugger-lists-canvas" transform="scale(2)"><defs /></g>', () => {
    expect(LIST_SCALE, 'LIST_SCALE matches TREE_SCALE (2)').toBe(2);

    const { container } = render(renderLayer(undefined));
    const layer = container.querySelector('#debugger-lists-canvas');
    expect(
      {
        tag: layer?.tagName.toLowerCase(),
        transform: layer?.getAttribute('transform'),
        firstChild: layer?.firstElementChild?.tagName.toLowerCase(),
      },
      'ListLayer renders <g id="debugger-lists-canvas" transform="scale(2)"><defs /></g>'
    ).toEqual({
      tag: 'g',
      transform: 'scale(2)',
      firstChild: 'defs',
    });
  });

  it('draws lists and updates shapes when the lists prop changes', async () => {
    const { container, rerender } = render(renderLayer(oneNodeAt(100)));
    const layer = () => container.querySelector('#debugger-lists-canvas')!;

    await waitFor(() =>
      expect(
        [...layer().querySelectorAll('text')].map((t) => t.textContent),
        'initial render with node 5 named head: labels in #debugger-lists-canvas'
      ).toEqual(expect.arrayContaining(['5', 'head']))
    );

    rerender(renderLayer(twoNodes));
    await waitFor(() =>
      expect(
        {
          circles: layer().querySelectorAll('circle').length,
          labels: [...layer().querySelectorAll('text')].map((t) => t.textContent),
          markers: layer().querySelectorAll('g[data-pointer-marker="true"]').length,
        },
        'after rerender with two linked nodes (5 -> 9, named head): circles, labels, and pointer marker'
      ).toEqual({
        circles: 2,
        labels: expect.arrayContaining(['5', '9', 'head']),
        markers: 1,
      })
    );
  });

  it('redraws in the new theme immediately when darkMode switches', async () => {
    const { container, rerender } = render(renderLayer(oneNodeAt(100), true));
    const circleColours = () => {
      const circle = container.querySelector('#debugger-lists-canvas circle');
      return {
        fill: circle?.getAttribute('fill')?.toUpperCase(),
        stroke: circle?.getAttribute('stroke')?.toUpperCase(),
      };
    };

    await waitFor(() =>
      expect(
        circleColours(),
        'ListLayer rendered in dark mode: circle uses canvasThemes.dark colours'
      ).toEqual({
        fill: canvasThemes.dark.nodeFill.toUpperCase(),
        stroke: canvasThemes.dark.ink.toUpperCase(),
      })
    );

    await act(async () => rerender(renderLayer(oneNodeAt(100), false)));
    expect(
      circleColours(),
      'ListLayer switched from dark mode to light mode: circle immediately redraws with canvasThemes.light colours'
    ).toEqual({
      fill: canvasThemes.light.nodeFill.toUpperCase(),
      stroke: canvasThemes.light.ink.toUpperCase(),
    });
  });

  describe('unmount cleanup during motion', () => {
    const prototype = SVGElement.prototype as unknown as SVGGraphicsElement;
    let stubbedGetBBox: typeof prototype.getBBox;
    let measuredOffPage = 0;

    beforeEach(() => {
      measuredOffPage = 0;
      stubbedGetBBox = prototype.getBBox;
      prototype.getBBox = function measure(this: SVGGraphicsElement) {
        if (!this.isConnected) measuredOffPage += 1;
        return stubbedGetBBox.call(this);
      };
    });

    afterEach(() => {
      prototype.getBBox = stubbedGetBBox;
    });

    it('calls finish() in useLayoutEffect cleanup while SVG elements are still attached', () => {
      const { rerender, unmount } = render(renderLayer(oneNodeAt(100)));
      rerender(renderLayer(oneNodeAt(300)));

      unmount();

      expect(
        measuredOffPage,
        'unmounting ListLayer mid-motion: getBBox must never run on detached SVG elements'
      ).toBe(0);
    });
  });
});
