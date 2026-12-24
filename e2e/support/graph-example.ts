/** The worked example in docs/graph-staging.md, before and after deleting vertex 5. */
export const vertices = [2, 5, 9, 12, 17];
export const path = ['2-5', '5-9', '9-12', '12-17'];
export const cycle = ['2-5', '5-9', '5-12', '9-12', '12-17'];
export const survivors = [2, 9, 12, 17];
export const remaining = ['9-12', '12-17'];

/** Graph share links store the vertex count, labels, then pairs of endpoints. */
export const graphData = (labels: number[], edges: string[]) =>
  [labels.length, ...labels, ...edges.flatMap(edge => edge.split('-').map(Number))];
