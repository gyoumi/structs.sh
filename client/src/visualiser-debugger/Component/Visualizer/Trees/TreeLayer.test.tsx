// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { DrawnTrees } from './drawTrees';
import TreeLayer from './TreeLayer';

const oneNodeAt = (x: number): DrawnTrees => ({
  nodes: [{ key: '0x1', label: '5', x, y: 0 }],
  edges: [],
  names: [],
});

const prototype = SVGElement.prototype as unknown as SVGGraphicsElement;
const { getBBox } = prototype;
let measuredOffPage = 0;

beforeEach(() => {
  measuredOffPage = 0;
  prototype.getBBox = function measure(this: SVGGraphicsElement) {
    if (!this.isConnected) measuredOffPage += 1;
    return { x: 0, y: 0, width: 0, height: 0 } as DOMRect;
  };
});

afterEach(() => {
  prototype.getBBox = getBBox;
});

it('leaving the page in mid motion measures nothing that has left it, which throws in Firefox', () => {
  const page = (x: number) => (
    <svg>
      <TreeLayer trees={oneNodeAt(x)} />
    </svg>
  );
  const { rerender, unmount } = render(page(100));
  rerender(page(300));

  unmount();

  expect(measuredOffPage, 'getBBox calls on shapes already removed, as node 5 moves').toBe(0);
});
