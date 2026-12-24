/** Runs inside the browser, both in GraphPage and in the step recorder. */
export function readGraph(canvas: Element) {
  // Rewind keeps faded SVG elements in the DOM. Only count the visible drawing.
  const dark = document.documentElement.dataset.structsTheme === 'dark';
  const fill = dark ? 'rgb(27, 27, 66)' : 'rgb(255, 255, 255)';
  const ink = dark ? 'rgb(236, 238, 255)' : 'rgb(35, 34, 94)';
  const visible = (el: Element) => Number(getComputedStyle(el).opacity) > 0;
  for (const text of canvas.querySelectorAll('text')) {
    if (visible(text) && !(text.previousElementSibling instanceof SVGCircleElement)) {
      throw new Error(`Graph label "${text.textContent}" has no circle`);
    }
  }
  const nodes = Array.from(canvas.querySelectorAll('circle')).flatMap(circle => {
    const text = circle.nextElementSibling;
    const labelled = text instanceof SVGTextElement && visible(text);
    const drawn = visible(circle);
    if (!drawn && !labelled) return [];
    // A lone label or circle is a broken vertex. Keep it visible in the diff.
    return [{
      label: drawn && labelled ? Number(text.textContent) : -1, x: circle.cx.baseVal.value, y: circle.cy.baseVal.value,
      marked: getComputedStyle(circle).fill !== fill,
    }];
  }).sort((a, b) => a.label - b.label);

  // A straight edge must meet two rims. A floating endpoint or arrow is a failure.
  const endpoint = (point: DOMPoint) => {
    const node = nodes.find(n => Math.abs(Math.hypot(n.x - point.x, n.y - point.y) - 26) < 0.5);
    return node?.label ?? -1;
  };
  const lines = Array.from(canvas.querySelectorAll<SVGGeometryElement>('path, line'))
    .filter(line => !line.closest('defs') && visible(line)).map(line => {
      const length = line.getTotalLength();
      const start = line.getPointAtLength(0);
      const end = line.getPointAtLength(length);
      const style = getComputedStyle(line);
      const straight = Math.abs(length - Math.hypot(end.x - start.x, end.y - start.y)) < 0.1;
      const plain = style.markerStart === 'none' && style.markerEnd === 'none';
      const [a, b] = [endpoint(start), endpoint(end)].sort((x, y) => x - y);
      return { a, b, key: straight && plain ? `${a}-${b}` : 'curved or directed', marked: style.stroke !== ink };
    }).sort((a, b) => a.a - b.a || a.b - b.b);
  return {
    labels: nodes.map(n => n.label),
    centres: nodes.map(n => [n.label, Math.round(n.x) + 0, Math.round(n.y) + 0]),
    edges: lines.map(line => line.key),
    litVertices: nodes.filter(n => n.marked).map(n => n.label),
    litEdges: lines.filter(line => line.marked).map(line => line.key),
  };
}

export function describeGraph(view: ReturnType<typeof readGraph>) {
  return {
    vertices: view.centres.map(([label, x, y]) => `${label}@${x},${y}`).join(' '),
    edges: view.edges.join(' '),
    litVertices: view.litVertices.join(' '),
    litEdges: view.litEdges.join(' '),
  };
}
