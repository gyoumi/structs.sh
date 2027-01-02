// Reads the new SVG.js debugger drawing (`#debugger-lists-canvas` and
// `#debugger-trees-canvas`) via the shared DOM canvas reader
// (`e2e/support/canvas-reader-dom.ts`), and reads `struct node`'s active role
// and pointer field(s) from the Configure panel.
import { readCanvasInPage, type RawLayer } from '../../e2e/support/canvas-reader-dom.ts';
import { drawingSvg, readShownConfig } from './configPage.ts';
import type { DrawnGraph, NodeConfig } from './drawingGraph.ts';
import type { PointerField } from './drawingProgram.ts';

const SEEN = 0.01;
const FULL = 0.99;

const isSeen = (opacity: number): boolean => opacity >= SEEN;
const isFaded = (opacity: number): boolean => opacity >= SEEN && opacity < FULL;

function collectFaded(prefix: string, layer: RawLayer, out: string[]): void {
  for (const node of layer.nodes) if (isFaded(node.opacity)) out.push(`${prefix} node ${node.label}`);
  for (const line of layer.lines) if (isFaded(line.opacity)) out.push(`${prefix} arrow (${line.x1}, ${line.y1})`);
  for (const marker of layer.markers) if (isFaded(marker.opacity)) out.push(`${prefix} marker (${marker.x}, ${marker.y})`);
  for (const name of layer.names) if (isFaded(name.opacity)) out.push(`${prefix} name ${name.name}`);
}

/** The debugger drawing across both SVG.js layers, in canvas units. */
export function readDrawnGraph(doc: Document): DrawnGraph {
  const svg = drawingSvg(doc);
  if (!svg) {
    return {
      list: { nodes: [], arrows: [], markers: [], names: [] },
      tree: { nodes: [], lines: [], names: [] },
      faded: [],
    };
  }
  const raw = readCanvasInPage(svg);
  const faded: string[] = [];
  collectFaded('list', raw.list, faded);
  collectFaded('tree', raw.tree, faded);
  return {
    list: {
      nodes: raw.list.nodes
        .filter((n) => isSeen(n.opacity))
        .map((n) => ({ text: n.label, x: n.x, y: n.y, textWidth: n.labelWidth })),
      arrows: raw.list.lines
        .filter((l) => isSeen(l.opacity) && l.curve !== undefined)
        .map((l) => ({ x1: l.x1, y1: l.y1, x2: l.x2, y2: l.y2, arrowhead: l.arrowhead, curve: l.curve! })),
      markers: raw.list.markers.filter((m) => isSeen(m.opacity)).map(({ x, y }) => ({ x, y })),
      names: raw.list.names
        .filter((n) => isSeen(n.opacity) && n.name.trim() !== '')
        .map(({ name, x, y, width }) => ({ name, x, y, width })),
    },
    tree: {
      nodes: raw.tree.nodes
        .filter((n) => isSeen(n.opacity))
        .map((n) => ({ text: n.label, x: n.x, y: n.y, textWidth: n.labelWidth })),
      lines: raw.tree.lines
        .filter((l) => isSeen(l.opacity))
        .map(({ x1, y1, x2, y2, arrowhead }) => ({ x1, y1, x2, y2, arrowhead })),
      names: raw.tree.names
        .filter((n) => isSeen(n.opacity) && n.name.trim() !== '')
        .map(({ name, x, y, width }) => ({ name, x, y, width })),
    },
    faded,
  };
}

const parseField = (text: string | undefined): PointerField | null => {
  const field = /\* (next|left|right)$/.exec(text ?? '')?.[1];
  return field === 'next' || field === 'left' || field === 'right' ? field : null;
};

/** `struct node`'s active role and pointer field(s) in Configure, or null while absent. */
export function readNodeConfig(doc: Document): NodeConfig | null {
  const row = readShownConfig(doc).types?.find((r) => r.text === 'struct node');
  if (!row) return null;
  if (row.role === 'Linked List Node') {
    const next = parseField(row.selects[1]);
    return next ? { role: 'linkedList', next } : null;
  }
  if (row.role === 'Binary Tree Node') {
    const left = parseField(row.selects[1]);
    const right = parseField(row.selects[2]);
    return left && right ? { role: 'binaryTree', left, right } : null;
  }
  return null;
}
