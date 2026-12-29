// Helpers for the drawing unit tests (2c.4) on the new SVG.js canvas:
// kitTrees writes a heap as canonical list strings (`??` for unset values),
// kitBinaryGraph builds the binary tree graph, and layOutList / layOutTree
// produce DrawnGraph fixtures with the exact SVG.js geometry (NODE_GAP 204,
// NODE_RADIUS 52, ARROW_END_RADIUS 67, marker tip +54, list names +148/+40,
// tree names -68/-40).

export const hn = (id, value, links) => ({ id, value, links });
export const heapOf = (nodes, pointers = []) => ({ nodes, pointers: pointers.map(([name, at]) => ({ name, at })) });

export const NODE_GAP = 204;
export const NODE_RADIUS = 52;
export const ARROW_END_RADIUS = 67;
const DIAG_START = NODE_RADIUS * Math.SQRT1_2;
const DIAG_END = ARROW_END_RADIUS * Math.SQRT1_2;

export function circlesOf(heap, field) {
  const next = new Map(heap.nodes.map((n) => [n.id, n.links[field]]));
  const circles = [];
  for (const { id } of heap.nodes) {
    const walk = [id];
    while (next.has(next.get(walk.at(-1))) && !walk.includes(next.get(walk.at(-1)))) walk.push(next.get(walk.at(-1)));
    if (next.get(walk.at(-1)) === id && !circles.flat().includes(id)) circles.push(walk);
  }
  return circles;
}

const textOfValue = (value) => (value === null ? '??' : String(value));

export function kitTrees(heap, field) {
  const live = new Set(heap.nodes.map((n) => n.id));
  const circles = circlesOf(heap, field);
  const round = new Set(circles.flat());
  const render = (node) => {
    const names = heap.pointers.filter((p) => p.at === node.id).map((p) => p.name).sort();
    const kids = heap.nodes.filter((n) => n.links[field] === node.id && !round.has(n.id)).map(render).sort();
    const text = textOfValue(node.value);
    return `${text}${names.length > 0 ? `<-${names.join(',')}` : ''}${kids.length > 0 ? `(${kids.join(' ')})` : ''}`;
  };
  const ends = heap.nodes.filter((n) => !live.has(n.links[field])).map(render);
  const rounds = circles.map((ids) => {
    const texts = ids.map((id) => render(heap.nodes.find((n) => n.id === id)));
    return texts.map((_, k) => `[${texts.slice(k).concat(texts.slice(0, k)).join(' ')}]`).sort()[0];
  });
  return [...ends, ...rounds].sort();
}

export const widthOf = (text) => 23 * text.length + 10;
export const dn = (text, x, y) => ({ text, x, y, textWidth: widthOf(text) });
export const emptyDrawnGraph = () => ({
  list: { nodes: [], arrows: [], markers: [], names: [] },
  tree: { nodes: [], lines: [], names: [] },
  faded: [],
});

export const straightListArrow = (a, b) => {
  const p0 = { x: a.x + NODE_RADIUS, y: a.y };
  const p3 = { x: b.x - ARROW_END_RADIUS, y: b.y };
  const p1 = { x: p0.x + (p3.x - p0.x) / 3, y: p0.y };
  const p2 = { x: p0.x + (2 * (p3.x - p0.x)) / 3, y: p0.y };
  return { x1: p0.x, y1: p0.y, x2: p3.x, y2: p3.y, arrowhead: true, curve: [p0, p1, p2, p3] };
};

export const joiningListArrow = (a, b) => {
  const angle = (135 * Math.PI) / 180;
  const p0 = { x: a.x + NODE_RADIUS, y: a.y };
  const p3 = { x: b.x + ARROW_END_RADIUS * Math.cos(angle), y: b.y + ARROW_END_RADIUS * Math.sin(angle) };
  // Matches client listArrows.ts (count = 1, nth = 1): lane = 57, bend = 14, scaled x2.
  const p1 = { x: a.x + 142, y: a.y };
  const p2 = { x: b.x - 90, y: b.y + 90 };
  return { x1: p0.x, y1: p0.y, x2: p3.x, y2: p3.y, arrowhead: true, curve: [p0, p1, p2, p3] };
};

export const backListArrow = (a, b) => {
  const p0 = { x: a.x - DIAG_START, y: a.y - DIAG_START };
  const p3 = { x: b.x + DIAG_END, y: b.y - DIAG_END };
  const control = { x: (a.x + b.x) / 2, y: a.y - 210 };
  const p1 = { x: p0.x + (2 / 3) * (control.x - p0.x), y: p0.y + (2 / 3) * (control.y - p0.y) };
  const p2 = { x: p3.x + (2 / 3) * (control.x - p3.x), y: p3.y + (2 / 3) * (control.y - p3.y) };
  return { x1: p0.x, y1: p0.y, x2: p3.x, y2: p3.y, arrowhead: true, curve: [p0, p1, p2, p3] };
};

export const treeLineBetween = (a, b) => {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  return {
    x1: a.x + NODE_RADIUS * ux,
    y1: a.y + NODE_RADIUS * uy,
    x2: b.x - ARROW_END_RADIUS * ux,
    y2: b.y - ARROW_END_RADIUS * uy,
    arrowhead: true,
  };
};

export const listMarkerAt = (node) => ({ x: node.x, y: node.y + 54 });
export const listNamesAt = (node, names) =>
  names.map((name, i) => ({ name, x: node.x, y: node.y + 148 + 40 * i, width: name.length * 20 }));

/** Lays out `heap` along `field` in the new SVG.js list geometry (rows with joining arrows from below, back arcs for circles). */
export function layOut(heap, field) {
  const live = new Set(heap.nodes.map((n) => n.id));
  const circles = circlesOf(heap, field);
  const onCircle = new Set(circles.flat());
  const last = new Set(circles.map((ids) => ids.at(-1)));
  const into = (id) =>
    heap.nodes
      .filter((n) => n.links[field] === id && !last.has(n.id))
      .sort((a, b) => Number(onCircle.has(b.id)) - Number(onCircle.has(a.id)));
  const depth = (node) => Math.max(0, ...into(node.id).map((kid) => 1 + depth(kid)));
  const place = new Map();
  let rowY = 50;
  const putRow = (node, x, y) => {
    place.set(node.id, { x, y });
    const kids = into(node.id);
    if (kids.length === 0) return;
    putRow(kids[0], x - NODE_GAP, y);
    for (const extra of kids.slice(1)) {
      rowY += 280;
      putRow(extra, x - NODE_GAP, rowY);
    }
  };
  for (const end of heap.nodes.filter((n) => !live.has(n.links[field]) || last.has(n.id))) {
    putRow(end, 200 + NODE_GAP * depth(end), rowY);
    rowY += 280;
  }
  const nodes = heap.nodes.map((n) => dn(textOfValue(n.value), place.get(n.id).x, place.get(n.id).y));
  const arrows = heap.nodes.filter((n) => live.has(n.links[field])).map((n) => {
    const a = place.get(n.id);
    const b = place.get(n.links[field]);
    if (last.has(n.id)) return backListArrow(a, b);
    return a.y > b.y ? joiningListArrow(a, b) : straightListArrow(a, b);
  });
  const markers = [];
  const names = [];
  for (const n of heap.nodes) {
    const own = heap.pointers.filter((p) => p.at === n.id).map((p) => p.name);
    if (own.length === 0) continue;
    const spot = place.get(n.id);
    markers.push(listMarkerAt(spot));
    names.push(...listNamesAt(spot, own));
  }
  return {
    graph: { list: { nodes, arrows, markers, names }, tree: { nodes: [], lines: [], names: [] }, faded: [] },
    place,
  };
}
