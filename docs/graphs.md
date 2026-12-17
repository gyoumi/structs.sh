# Graph visualiser

This is the plan for graphs in `structs.sh`, in two parts:

1. **Get it merged.** A DevSoc subcom team built a graph visualiser on
   `devsoc-unsw/structs.sh`'s `graphs-master` branch. A user can insert and
   delete vertices, and add and delete undirected edges, with the C code
   highlighted beside the drawing. Part 1 brings that work into this fork's
   `dev`, rebuilt on the parts the other visualisers use, with tests.
2. **Extend it.** Weighted and directed edges, then BFS and DFS, then
   Dijkstra, each running in Rust as a step log, as the hash table and heap
   do. Then the Structs CRUMBS templates that need them.

Graphs are step 1 to 4 of the visualiser track in
[`roadmap.md`](roadmap.md), and the graph templates are listed in
[`puzzle-ideas.md`](puzzle-ideas.md).

None of the decisions below are final. Change this document when they change.

## Where things stand

`graphs-master` branched from upstream before any of this fork's work, at
`68b98a9e`. It adds about 1,000 lines over 20 files, and is open as
devsoc-unsw/structs.sh#871 into upstream's `dev`. Most of it is the
`graph-visualiser/` folder:

| File | What it does |
|---|---|
| `data-structure/Graph.ts` | The graph and its rules: no self-loops, no duplicate edges, deleting a vertex deletes its edges. No drawing code |
| `data-structure/GraphicalGraph.ts` | The four operations. Each asks `Graph` whether it's allowed, then records the animation. Also `data` and `load`, which save the graph as `[vertex count, ...vertices, ...edge pairs]`, and New, which makes a random connected graph |
| `data-structure/GraphicalGraphNode.ts` | One vertex: a circle and its number |
| `animation-producer/` | A shared `GraphAnimationProducer` and one producer per operation |
| `util/util.ts` | `circularPositions` (vertices evenly spaced on a circle whose radius grows with the vertex count) and `getEdgePath` (a line between two vertices, trimmed at both rims) |
| `util/codeSnippets.ts` | The C code for each operation |
| `ARCHITECTURE.md` | The team's notes on how the classes connect |

The four operations, save and load work on that branch. What stands
between it and `dev`:

- **It draws with parts of its own.** `GraphicalGraphNode` draws circles and
  labels that BST's `GraphicalBSTNode` already draws. `.claude/rules/visualisers.md`
  doesn't allow that.
- **Its colours are hex values** (`#EBE8F4`, `#000000`, `#39AF8E`,
  `#F84F79`) in `util/constants.ts`. `dev`'s lint rejects hex in TypeScript,
  and the drawing won't follow dark mode.
- **It borrows the linked list's constants.** `util/constants.ts` re-exports
  `shapeAttributes`, `textAttributes` and `pathAttributes` from the linked
  list, so a change there moves the graph.
- **It has no tests.** Upstream's client has no test runner. The fork has Vitest and
  Playwright, and every behaviour needs a test (`.claude/rules/testing.md`).
- **Its save format hasn't met the fork's share links.** The fork puts a
  structure's data in the URL, and keeps it across theme changes with
  `snapshotState` and `restoreState`. Nobody has checked the graph's `data`
  and `load` through them yet.
- **It registers through files `dev` has replaced.** It adds the topic to
  `components/Topics/TopicCard.tsx`, which `dev` no longer has. On `dev` a
  topic appears through the `DataStructure` enum, the factory and the landing
  page's structure picker.
- **Its comments explain the code.** `dev`'s CI reports new comments in the
  visualiser code, and the comment-only edits it makes to the linked list's
  files can be dropped.

## Branches

- `graphs` is the parent branch, cut from `dev`. Every part 1 PR targets it,
  following `ship-a-step`.
- The first PR merges `upstream/graphs-master` into `graphs`, so the
  subcom's commits keep their authors. Copying the files in would lose that.
  #871 doesn't merge into upstream's `dev`: the graph goes to production with
  the fork, after part 1 ([`move-to-upstream.md`](move-to-upstream.md), 1a).
- After that merge, the subcom works on `graphs` rather than
  `graphs-master`.
- Merge `dev` into `graphs` regularly. The visualiser rewrite and hash table
  v2 also edit `step_log_wire.rs` and the shared shell.
- `graphs` merges into `dev` at the end of part 1, with a merge commit so
  the subcom's commits reach `dev`, and only once it's safe for production.
  The fork's `dev` goes to production at the move. Pushes to `graphs` don't
  deploy.
- Each part 2 checkpoint gets its own parent branch from `dev`
  (`graphs-weights`, `graphs-bfs`, `graphs-dijkstra`), merged into `dev` when
  the checkpoint is done.
- A change to the `crumbs` crate's public API needs a matching PR in snitch,
  which pins the crate by git rev.

## How progress is measured

- **Vitest** for `Graph.ts`, the layout maths, share-link encoding, and the
  visualiser driven through `VisualiserController` before it has a route, as
  the heap's checkpoint 2 was.
- **`cargo test`** in `game-server/crumbs/tests/` for every Rust algorithm in
  part 2.
- **Playwright** in `e2e/tests/graphs.spec.ts`, through the page objects in
  `e2e/support/`.
- **Screenshots** next to the BST visualiser at the same speed and theme,
  shown to the user.
- Tests come from a different agent from the code, and every assertion says
  the input, the behaviour and the expected value.

## Part 1: get it merged

```
1. It's in the fork ──► 2. It looks like the others ──► 3. It's in the app ──► Goal: into dev
```

### 1. It's in the fork

The subcom's visualiser runs on `graphs`, on this fork's shell, with every
CI check green, and `Graph.ts` is covered by unit tests.

**Done when** `/visualiser/graphs` inserts, deletes and connects vertices on
the fork's shell, and `pnpm run tsc`, `pnpm run lint` and `pnpm test` pass in
`client/`.

**Status:** not started.

#### 1a. Merge and register

- Merge `upstream/graphs-master` into `graphs`. A trial merge against the
  fork's `dev` on 17 December conflicts in six files: `.gitignore`,
  `TopicCard.tsx` (deleted on `dev`), `GraphicalDataStructureFactory.ts`,
  `typedefs.ts`, and the linked list's `LinkedListAnimationProducer.ts` and
  `util/constants.ts`.
- Resolve `TopicCard.tsx` by registering the topic the way the heap does:
  `DataStructure.GRAPHS`, the factory, and a drawing in the structure picker.
- Drop the comment-only edits to the linked list files and the comments
  that explain the graph's own code.
- Replace the hex colours with `canvasTheme` tokens. `#000000`, `#EBE8F4`
  and `#39AF8E` are already `ink`, `nodeFill` and `accent`. The delete colour,
  `#F84F79`, has no token, and the nearest is `danger`.

#### 1b. Unit tests for the model and the layout

Vitest, written from `Graph.ts`'s public interface:

- `insert`, `delete`, `addEdge` and `deleteEdge` return `true` only when the
  graph changed.
- A self-loop or a duplicate edge is refused, in either direction.
- Deleting a vertex deletes every edge that touches it.
- `edges` returns each edge once, as `[min, max]`, and `neighbours` returns
  them in ascending order.
- `circularPositions` puts one vertex at the centre, keys positions by
  vertex number (so `{5, 6, 7}` gives keys 5, 6 and 7), never returns `NaN`,
  and keeps neighbouring vertices `MIN_NODE_SPACING` apart.

The last group comes from four layout bugs the subcom's spec recorded
before it was removed from the branch. Each passed `tsc` and drew nothing on
screen.

### 2. It looks like the others

The graph is drawn and animated with BST's parts, follows both themes, and
keeps itself in share links.

**Done when** the Vitest suite for `GraphicalGraph` passes, and screenshots
of the graph next to the BST visualiser have been looked at and agreed.

**Status:** not started.

#### 2a. Agree the parts

Every drawn element and every motion, and where it comes from:

| Element or motion | Part |
|---|---|
| A vertex | `GraphicalBSTNode.from(key)`, sized by `nodeDiameter` and styled by `nodeStyle` and `textStyle` |
| A vertex appearing | `BSTInsertAnimationProducer.createNode` |
| A vertex disappearing | `BSTAnimationProducer.freeNode` |
| Vertices moving to the new circle after an insert or delete | `BSTAnimationProducer.updateNode` (400 ms) |
| A vertex highlighted, and unhighlighted | `highlightNode` (500 ms fade) and `unhighlightNode` |
| An edge | An SVG line styled with `lineStyle` and `strokeWidth`, on `getEdgePath`'s trimmed path |
| An edge appearing and disappearing | `BSTAnimationProducer.showLine` and `hideLine` |
| An edge highlighted | `BSTAnimationProducer.highlightLine` |
| Colours | `canvasTheme` tokens only |
| The page | `Stage`, `Transport`, `Operations`, `DataActions`, `ZoomControls` and `CodePanel` as they are. The narration line names the operation ("Add edge 2 4") |

Two parts are new, because no visualiser has anything like them. Each needs
the user's agreement before 2b:

- **The circular layout** (`circularPositions`). Trees place nodes by depth,
  lists and arrays in a row. Nothing places nodes on a circle. The radius
  depends only on the vertex count, so adding an edge moves nothing and
  replays look the same every time.
- **An edge between any two vertices.** BST's lines always join a parent to
  a child and end in an arrowhead. A graph edge joins any pair and, while
  graphs are undirected, has no arrowhead. `highlightLine` takes an arrow
  marker today, so it needs a small change to make the marker optional,
  which leaves BST and AVL as they are.

#### 2b. Rebuild `GraphicalGraph` on the agreed parts

Delete `GraphicalGraphNode` and the graph's copies of the linked list's
constants, and draw with the parts in 2a. Vitest drives the four operations
through `VisualiserController` and checks what the canvas ends with, as the
heap's 2c does.

#### 2c. Share links, reload and New

- Vitest for the branch's `data` and `load`: a graph round-trips with its
  edges, and `load` ignores data it can't read without throwing.
- Copy link and reload keep the graph, edges included, through the fork's
  URL share links.
- `snapshotState` and `restoreState` keep the graph across theme changes
  and resizes, as the other visualisers do.
- New makes a random connected graph each time, which the tests check.

#### 2d. Tidy

Run the `no-comments` skill on the graph folder, check every test still
explains its failures, and check the files are under the size limits.

### 3. It's in the app

**Done when** every behaviour in `e2e/tests/graphs.spec.ts` passes in CI, and
desktop and `390px` phone screenshots in both themes have been checked.

**Status:** not started.

#### 3a. e2e spec

The behaviours `tree-operations.spec.ts` checks for BSTs, for graphs:

- Each operation, including refused ones: a duplicate edge, an edge to a
  missing vertex, a self-loop.
- Copy link opens the same graph, edges included.
- Theme switching keeps the drawing.
- Playback: rewind, step and scrub through a delete that removes edges.
- Phone layout.

Selectors go in `e2e/support/visualiser-page.ts`, not in the spec.

#### 3b. Bombadil properties

If `bombadil` has merged into `dev`, add the graph to its visualiser
checkpoint. Once a run settles, every drawn edge joins two drawn vertices,
the drawn vertex count matches the model, and no coordinate is `NaN`.
Otherwise this moves to the Bombadil roadmap.

#### 3c. Visual pass and tidy

Screenshots next to BST at the same speed and theme, and a 20-vertex graph
zoomed out, shown to the user.

### Goal: into dev

`graphs` merges into `dev` with every check green, and `roadmap.md` marks
step 1 of the visualiser track done.

## Part 2: extend it

```
4. Weights and direction ──► 5. BFS and DFS ──► 6. Dijkstra ──► 7. CRUMBS templates
```

### Decisions

- **Algorithms run in Rust.** BFS, DFS and Dijkstra go in
  `game-server/crumbs` as step logs, through `step_log_wire.rs`, as the hash
  table and heap do. The visualiser rewrite is moving every visualiser that
  way, and the CRUMBS templates score from the same code, so writing them in
  TypeScript first would mean writing them twice.
- **The four editing operations stay in TypeScript for now.** The client
  sends the graph to `crumbs.wasm` with each algorithm request. Moving the
  editing operations to Rust belongs to the visualiser rewrite, as a
  one-to-one port.
- **Neighbours are visited in ascending order.** `Graph.neighbours` already
  returns them that way, and the order decides what BFS and DFS show, so the
  Rust code and the C snippets use the same order.

### 4. Weights and direction

- Edges get an optional weight and a direction. A picker in the header's
  shared variant picker switches between undirected and directed, as the
  heap's min and max do.
- Directed edges end in BST's arrowhead marker.
- A weight is drawn on its edge. No visualiser draws a label on a line, so
  this is a new part, agreed before it's built.
- Share links carry weights and direction.

**Done when** Vitest and e2e cover adding, deleting and sharing weighted and
directed edges, and screenshots are agreed.

### 5. BFS and DFS

- A `graph` module in `crumbs` with BFS and DFS from a chosen vertex, each
  producing a step log: visit, enqueue or push, dequeue or pop, and each edge
  looked at.
- The queue or stack is drawn under the graph with sorting's
  `GraphicalSortsElement` boxes and pointer, as the heap draws its array.
- Visited vertices use `highlightNode`. Tree edges use `highlightLine`.
- The C code panel follows each step, as every visualiser's does.

**Done when** `cargo test` covers BFS and DFS on graphs with unreachable
vertices, cycles and ties, the Vitest step player plays them, and the e2e
spec covers both.

### 6. Dijkstra

- Dijkstra in `crumbs`, using the heap's Rust engine as its priority queue.
- The queue is drawn with the heap's array view, and the distance to each
  vertex as a row of sorting's boxes.
- Each relaxation highlights the edge, and each improved distance updates
  its box, so a user sees Dijkstra correct a distance.

**Done when** `cargo test` checks the distances and the number of
corrections on weighted graphs, and the e2e spec plays a run that corrects a
distance.

### 7. CRUMBS templates

From [`puzzle-ideas.md`](puzzle-ideas.md), in order: "Dijkstra changes its
mind", "Fool BFS", then the BFS templates (layer sizes, long queue). Each
template is brute-forced at small sizes and has a panel for the counts it
scores, as the launch templates do.

## Open questions

1. Is the subcom team taking part 2, or part 1 as well?
2. Are the circular layout and the graph edge agreed as new parts (2a)?
3. Does DFS come with BFS in checkpoint 5, or after Dijkstra?

## Follow-ups

- Prim and Kruskal, once union-find is in (step 6 of the visualiser track).
- Topological sort and cycle detection on directed graphs.
- A layout that suits more than about 20 vertices. A force-directed layout
  draws a different picture on every replay, so it would need a fixed seed.
