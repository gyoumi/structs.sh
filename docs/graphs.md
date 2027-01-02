# Graph visualiser

**The graph editor is already on `dev` in both repositories.** DevSoc
merged [#871](https://github.com/devsoc-unsw/structs.sh/pull/871) in
[`81b61f48`](https://github.com/devsoc-unsw/structs.sh/commit/81b61f487e0b3ebf9e0306e7c066627709e2dbb1).
The fork includes that merge and the editor adapted to the shared UI.

After `structs-compiler` lands in `dev`, [Part 2](#part-2-extend-it)
starts by running the existing editor's four operations in compiled C.
Keep the same page, controls, drawing and playback. The later checkpoints
add graph modes, traversals and Dijkstra.

## Part 1: existing editor

The DevSoc subcommittee built the editor on `graphs-master`. The fork
adapted it in [#169](https://github.com/gyoumi/structs.sh/pull/169) and
merged it into `dev` in [#170](https://github.com/gyoumi/structs.sh/pull/170).
[`457e78f2`](https://github.com/gyoumi/structs.sh/commit/457e78f2d6fa39f03c9cf079cd4e9b49037812ef)
reconciled the histories, including the final #871 fixes for unsafe labels
and deletion with gaps in the labels. The [ancestry checks](move-to-upstream.md#1a-graphs)
and [staging walkthrough](graph-staging.md#ship-the-ui-graph-editor-and-browser-debugger-together)
cover release verification.

The [existing editor](../client/src/visualiser-src/graph-visualiser/ARCHITECTURE.md)
at `/visualiser/graphs` is the baseline for the port.

- Insert and delete vertices, and add and delete undirected edges. Reject
  missing endpoints, self-loops and duplicates, including reversed pairs.
  Deleting a vertex removes all incident edges. Reinserting it restores
  only the label.
- Lay out sorted labels clockwise from the top. Centre a lone vertex.
  Edge edits leave positions unchanged. Vertex edits move the surviving
  edges and vertices together. Keep the existing connected graph generator.
- Preserve sparse labels, isolated vertices, empty snapshots and the
  20-vertex limit. At capacity, edge edits remain available. Keep
  keyboard and phone input, theme changes, rewind and sharing covered by
  the [worked example](graph-staging.md#a-worked-example-for-design-review-and-tests)
  and [editor scenarios](../e2e/tests/graphs.spec.ts).

## Reuse and extension

Start with the largest existing implementation that fits. Reuse an entire
visualiser or algorithm when possible, including its C, step generation,
drawing and playback. When only part fits, extract or extend that part
for both callers. Apply the same rule to individual components, helpers,
constants and tests. Add new code only for behaviour the existing parts
cannot express.

| Need | Reuse or extend |
|---|---|
| Editor and layout | Keep [`GraphicalGraph`](../client/src/visualiser-src/graph-visualiser/data-structure/GraphicalGraph.ts), `circularPositions`, `generateNumbers`, validation and the snapshot helpers. Change the source of the operation steps in place. |
| Dijkstra priority queue | Share the [heap visualiser](heap.md) with both variants, from the C heap operations to the tree, array, slot layout, comparisons, swaps and playback. Extend it to draw inside the graph's stage and support larger queues. |
| BFS, DFS and distances | Share traversal code where the behaviour agrees. Extend the sorting cells, pointers and motion used by the heap. Use the recorded C calls for recursive DFS. Share path inspection across all three algorithms. |
| Vertices and edges | Keep `GraphicalBSTNode.vertex` and [`GraphAnimationProducer`](../client/src/visualiser-src/graph-visualiser/animation-producer/GraphAnimationProducer.ts), which extends `BSTAnimationProducer`. Reuse node and line motion, highlights, arrowheads and theme tokens. |
| Geometry and styling | Use `getPointerStartEndCoordinates`, `unionBounds`, shared sizes and `canvasTheme`. Extend the existing edge geometry for opposing arcs and weight labels. |
| Controls and playback | Reuse the shared variant picker, operations panel, keypad, stage, transport, zoom, data actions and code panel. Use the existing session, timeline, step counters and source mapping. |
| Tests | Extend the existing controller tests, Playwright page objects and recording readers, and Bombadil actions and properties. |

Keep algorithm-specific decisions in their owning modules. For example,
the heap owns sifting and moving entries. Dijkstra decides whether to
lower a key or push another entry. Keep shared components usable by their
other callers without graph-specific branches. Check those callers for
regressions whenever shared behaviour changes.

## Part 2: extend it

The four [product roadmap](roadmap.md#2-visualisers-and-game-grow-together)
checkpoints continue the [compiler plan](structs-compiler.md#graphs-part-2)
at step 12. Start each branch from the updated `dev` after its predecessor lands.
Small PRs target the checkpoint's parent branch. Once the checkpoint is
ready, open a PR from that branch back into `dev`.

| Step | Parent branch | What ships together |
|---|---|---|
| [12](#step-12-port-the-existing-editor-to-c) | `graphs-c` | Today's editor running compiled C, with matching behaviour and motion |
| [13](#step-13-weights-and-direction) | `graphs-weights` | Two representations, direction, weights and versioned links |
| [14](#step-14-bfs-and-dfs) | `graphs-traversals` | BFS, recursive DFS and iterative DFS |
| [15](#step-15-dijkstra) | `graphs-dijkstra` | Shared heap implementation, both Dijkstra variants and path inspection |

### At every checkpoint

- Write a failing test first. Run real compiled C in Vitest and check the
  recorded results, source mapping and controller playback. Extend the
  [page C checks](../verification/README.md) for the code that ships.
- Keep the displayed C faithful to the executed operation. Derive steps
  from the recording. TypeScript handles inputs, layout and playback.
  Check the [reuse plan](#reuse-and-extension) before introducing an
  algorithm, visualiser, UI component or helper. Exercise both the
  original and new uses of any shared extension.
- Cover the checkpoint in Playwright, including refused operations, code
  highlights, stepping back, replay, scrubbing, changing theme and sharing.
  Check desktop and phone in both themes. Compare drawings side by side
  with the corresponding existing visualiser at the same speed and theme.
- Extend [Bombadil's graph actions and properties](../bombadil/specs/visualiser-graphs.ts)
  with each feature. Before each parent merge, run targeted desktop and
  phone exploration against that build. Keep nightly exploration. Turn
  failures into small, reproducible regression tests.

### Step 12. Port the existing editor to C

**12a. Record and port the four edits.** Replay the six
[editor recordings](../e2e/fixtures/visualiser-steps/graphs) and capture
motion before changing the page. Include moving endpoints, fading all
incident edges together, deleting an isolated vertex and inserting into
an empty graph. Follow the [contributor workflow](adding-algorithms.md#graph-traversals)
to implement `insert`, `delete`, `addEdge` and `deleteEdge` in `graph.c`
using adjacency lists. Map recorded operations to `graphSteps`.

Keep the original non-negative safe-integer labels on the canvas and in
links. Pass compact, zero-based indices into the sorted labels to C. Show
the mapping, identify the visualiser as the caller and show its actual
arguments beside the code. For labels
`[2, 5, 8, 13, 21]`, connecting 5 to 13 calls `addEdge(g, 1, 3)`. Test
reindexing after edits, including labels 0 and 4294967296 together.

**12b. Switch the existing editor to recorded C steps.** Preserve the
circular layout, generator, 20-vertex limit, edge editing at capacity,
validation, isolated vertices and existing links. The completed edit
remains the shareable state while playback is paused. A rejected edit
preserves the last successful run.

**Ready to merge when** the [baseline](../e2e/README.md#graph-editor-baseline)
and [editor scenarios](../e2e/tests/graphs.spec.ts) agree on graph state,
positions, edge endpoints, emphasis, motion, narration and highlighted
operations. Investigate line differences against the real source before
changing expectations. Compare the two pages side by side, then remove
the production TypeScript model in `Graph.ts` and the separate listing in
`codeSnippets.ts`.

### Step 13. Weights and direction

**13a. Represent one graph two ways.** Extend the shared header picker
to offer independent representation, direction and weight controls on
desktop and phone. Default to an undirected, unweighted adjacency list.
Offer a compiled adjacency matrix. Switch between operations using the
same snapshot. Preserve labels, isolated
vertices, edges, layout and neighbour order. Compare equivalent operations
by resulting graph state, allowing different C lines for each storage format.

**13b. Apply these rules to both representations.**

| Change | Result |
|---|---|
| Undirected to directed | Replace each edge with two opposite arcs of the same weight. |
| Directed to undirected | Keep a lone arc's weight or collapse equal weights. For unequal stored weights, ask before keeping the smaller one. Cancel leaves the graph intact. |
| Enable weights | Restore stored weights. Give an edge with no stored weight 1. |
| Disable weights | Retain the stored values and use cost 1 in algorithms. |
| Add or edit a weight | Accept integers 0–99. Prefill 1 on add and allow editing in place. Generate random weights from 1–9. |

Use `NO_EDGE = -1` in the weighted matrix so zero remains a valid cost.
Keep the ban on self-loops. Reject duplicate edges in undirected mode and
duplicate ordered pairs in directed mode. At 20 vertices the respective
limits are 190 edges and 380 arcs.

**13c. Draw and share.** Draw straight undirected edges and straight
one-way arrows. Curve opposing arrows symmetrically. Reuse the BST
arrowhead and put horizontal rounded weight badges at the midpoints.
Highlight the line, arrowhead and badge together.

Extend the [snapshot format](../client/src/visualiser-src/graph-visualiser/util/shareEncoding.ts)
with a version, labels, edges, stored weights, representation, direction
and a separate weights-enabled flag. Read old numeric links as undirected,
unweighted adjacency lists. Keep sharing the completed edit during playback.

**Ready to merge when** both representations survive the same edits and
switches. Check opposing arrows, cancellation, weights 0 and 99, and
off → share → reload → on. Update Bombadil's undirected edge, capacity
and link assumptions and keep legacy link coverage.

### Step 14. BFS and DFS

**14a. Run compiled traversals on a snapshot.** Leave the graph unchanged.
Use one editable **Start vertex** for BFS, both DFS variants and Dijkstra.
Prefill the smallest label and remember the choice across algorithms.
Reject a missing start and disable traversal on an empty graph. Stop after
the reachable component. An isolated start visits only itself. Show the
completion count and list unreachable vertices.

Follow outgoing edges in ascending label order regardless of edit order.
BFS and DFS ignore weights. Run the same inputs on lists and matrices.

| Algorithm | State to show | Behaviour |
|---|---|---|
| BFS | FIFO queue | Mark on discovery and enqueue each reachable vertex once. |
| Recursive DFS (default DFS) | Active C calls | Visit the lowest eligible neighbour first and show the return to its caller. |
| Iterative DFS | Explicit stack | Push eligible neighbours in reverse order and mark on pop. Keep duplicate pending entries visible and skip repeated visits. |

**14b. Play the recorded steps.** Let students switch DFS variants
between runs. Keep the graph, queue or stack, visit order and C panel
visible. Reuse appropriate C operations, sorting's
`GraphicalSortsElement` cells, pointers and motion, and the existing
`highlightNode` and `highlightLine` methods. Expand **Show algorithm state**
for labels, C indices, discovery and parent details. Default playback shows
discoveries, visits and queue or stack changes, grouping consecutive skipped
neighbours. Detailed playback shows each neighbour check.

**Ready to merge when** edges 1–2, 1–3 and 2–4 from start 1 give BFS order
`1, 2, 3, 4` and both DFS orders `1, 2, 4, 3`. Vertex 5 stays isolated.
Check cycles, converging branches, a sink, an isolated start, and repeated
stack entries. Compare visit order across DFS variants while verifying
each variant's own stack, calls and C highlights through rewind.

### Step 15. Dijkstra

**15a. Share the heap implementation.** Extract common C operations,
including sift-up and sift-down, from the [heap visualiser](heap.md).
Share insertion, removal and comparison logic wherever their semantics
agree. Keep indexed position updates specific to that variant. Reuse
the heap's array and tree drawing, slot layout, comparison and swap
animations, and playback. Keep integer min/max heaps readable. Use explicit
vertex and distance entries for Dijkstra. Compare by distance, breaking
ties by lower label. Keep the code panel and step mapping accurate when
moving C into helpers. Regression-test both standalone heap orders, including
insert, pop, rebuild, comparison counts, swaps and motion.

**15b. Offer two compiled implementations.** Switch between runs, keeping
the graph and start. Follow outgoing edges using non-negative costs.
Update the predecessor only on a strict improvement.

- **Lazy heap (default).** Push a fresh entry on every improvement. On
  removal, skip a stale cost before visiting or scanning neighbours.
- **Indexed heap.** Keep one entry per queued vertex. Maintain `pos` on
  insertion, swap, root replacement and removal. Use −1 for absence.
  Decrease the existing key via a direct lookup and sift it up in
  O(log V). Never scan the queue for a vertex.

Show the heap array in slot order and a separate distance row. Mark stale
entries. Expand **Show algorithm state** for the tree and the indexed
position array. Allow access to every slot even when the lazy queue exceeds
the vertex count. Accommodate distances above 99 and heaps larger than
the standalone page's 15 slots. A standalone change-priority control
remains separate work.

**15c. Inspect paths.** Keep parent edges visible. Select a destination
on the graph or distance row to highlight its path and show its cost.
Use dashed lines for tentative routes and solid lines for final ones.
Follow the recorded predecessors through corrections and rewind. A vertex
at infinity is undiscovered during the run and unreachable at completion.
Clear the selection without restarting. Reuse path inspection for BFS (fewest hops)
and DFS (discovery path, with no shortest-path guarantee).

**15d. Keep counters internal.** Highlight each checked edge and show
distance, parent and queue changes. Retain the standard step indicator.
Keep statistics out of both the default and expanded views. Record counts
at step boundaries using the existing timeline, including grouped steps.

| Count | Increment when |
|---|---|
| Edge checks | An actual outgoing edge is examined, including an unsuccessful attempt. Empty matrix cells do not count. |
| Distance updates | A candidate strictly improves a distance, including the first finite route. |
| Corrections | An update replaces an already finite distance. |

Source initialisation and stale pops contribute to none of these counts.
Reuse heap comparison and swap counts separately. Restore all counts on seek.

**Ready to merge when** lists and matrices, with both heaps, agree on
distances, predecessors and the three graph counts. Cover ties, zero-cost
cycles, disconnected vertices and the examples below. Verify stale pops
never revisit vertices. Include a run where a decrease travels up two
levels. Check the standalone heap page and graph playback in Playwright
and extend Bombadil to both variants.

**Crowded queue regression.** On vertices 0–19 add directed arcs from 0
to each `i` in 1–9 at cost `i`, then from each `i` to every vertex 10–19
at cost `90 − 2i`. After processing vertex 9, all ten destinations cost 81.
The lazy heap has 90 entries, 80 stale. The indexed heap has 10. Verify
that the student can inspect the last slot and rewind on a phone.

### Future CRUMBS templates

**Prepare during steps 14–15.** Expose deterministic results and
predecessors from the compiled runs independently of the drawing. Preserve
these examples as algorithm tests. Keep enough information to evaluate a
chosen BFS path using the original weights.

- **Dijkstra changes its mind.** Use undirected edges 1–2 and 1–3 at
  cost 1 each, 2–4 at cost 5 and 3–4 at cost 2. From 1, the lower-label
  tie-break visits 2 first. Routing through 3 improves the cost to 4
  from 6 to 3. Both heaps finish with 8 checks, 4 updates and 1 correction.
  Only the lazy run discards a stale entry.
- **Fool BFS.** On that same graph, BFS first discovers 4 through 2.
  Both paths have two hops. The BFS path costs 6 and the cheapest costs 3.
- **Layer sizes and Long queue.** In the step 14 example the reachable
  BFS layers have sizes 1, 2, 1. The queue peaks at two vertices.

**When CRUMBS resumes**, start with [Dijkstra changes its mind](puzzle-ideas.md), then Fool
BFS, Layer sizes and Long queue. Defer puzzle generation, scoring integration
and gameplay UI until then. Reuse the compiled algorithms for scoring and
verify agreement with playback on fixed inputs and exhaustive small cases
before enabling a template. Keep saved puzzle versions reproducible.
A change to the `crumbs` crate's public API needs a matching PR in snitch,
which pins the crate by git revision.

## Follow-ups

- Let users drag vertices to reposition them and click or tap two vertices
  to add an edge. Keep the Operations panel available for keyboard users.
- Prim and Kruskal, once union-find is in (step 6 of the visualiser track).
- Topological sort and cycle detection on directed graphs.
- A layout that suits more than about 20 vertices. A force-directed layout
  draws a different picture on every replay, so it would need a fixed seed.
