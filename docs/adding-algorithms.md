# Adding algorithms and visualisers

Use the C students read to run the algorithm whenever the Structs compiler
can reproduce the behaviour we need. Keep drawing and playback in TypeScript.
The [compiler plan](https://github.com/gyoumi/structs.sh/blob/structs-compiler/docs/structs-compiler.md)
owns the compiler and debugger. This page describes how to add an algorithm.
The [rewrite spec](visualiser-rewrite.md) owns compatibility with existing
pages, and [Graphs](graphs.md#part-2-extend-it) owns traversal behaviour.

## What works today

On `structs-compiler`, steps **1a–11d** of
[`structs-compiler.md`](structs-compiler.md) are done: BST, Linked Lists, AVL,
Sorting (Bubble, Insertion, Selection, Merge, Quick), Heaps (min & max), and
Hash Tables (linear probing, quadratic probing, double hashing, separate
chaining) all run real C, and `/debugger` draws both trees and lists on shared
SVG.js parts (with Bombadil updated in #333). Graphs is the only remaining
visualiser topic. The branch stays separate from the
[move upstream](move-to-upstream.md). The fork's `dev` still uses its
existing implementations.

The [earlier proposal](https://github.com/gyoumi/structs.sh/blob/318abbbc3ee1e7d415fa276bc377d850a4aca0db/docs/adding-algorithms.md)
started with a shared Rust crate, generated TypeScript bindings and a
separate C listing. Pause that extraction. The heap and hash table
pages run C in place of their Rust step logs, the compiler keeps its Rust
instrumenter, and CRUMBS keeps its current scoring code. Revisit each port on its merits.

## What a contributor writes

1. **A worked example.** Give the input, result and what a student sees
   at each Next step. When replacing an existing implementation, capture
   its behaviour first. Include refused operations and steps where only
   the highlighted line changes.
2. **The C operation.** Start from the
   [BST example](https://github.com/gyoumi/structs.sh/blob/2da85190e4ac270ec57e4d32b578efd198d1b683/client/src/visualiser-src/binary-search-tree-visualiser/c/bst.c).
   Its `//@structs` annotations describe the tree and exported operations.
   Vite compiles the built-in source through a `.c?session` import.
   The compiled module carries the displayed source and its line mapping.
   Student programs in the debugger still compile in a browser worker.
3. **A function that turns a recorded run into drawing steps.** For the
   BST, each step describes the whole tree, its highlights and the source
   line to show. Keep page-specific compatibility rules beside that page.
   The debugger must still show what a student's own program did.
4. **A player and tests.** Reuse the existing animation producers, theme
   and transport. Test the real compiled operation, then replay the
   example through the controller and Playwright. Check previous step,
   rewind, scrubbing and the final shared structure. A new topic also
   needs its editor, layout, snapshot format and registration.

## Where to try it next

### Linked lists (done: steps 5a–6b)

Completed on `structs-compiler`: the linked list page runs `linked_list.c` and
`/debugger` renders lists on `GraphicalLinkedListNode` + SVG.js alongside trees,
with Bombadil's debugger specs updated in #333.

### Graph traversals (next)

Try one [BFS example](graphs.md#5-bfs-and-dfs) before committing to a graph
interface. The current annotations describe a tree. Show how a graph,
visited vertices and queue are identified from a real C run. Compare the
recording with the expected discovery order and the displayed C. Then
repeat with DFS and a stack. Share only the parts both examples need.

If a recording cannot distinguish a discovery from a repeated edge check,
document the missing information and try a small explicit annotation.
Keep the editor usable throughout. Decide whether to adopt the compiler
for traversals after both prototypes pass. Ship BFS and DFS together.

### Contributor tools

Once two topics use the same workflow, document the common steps for
running a single operation and inspecting its recording. Measure rebuild
time after editing C, recovery after a compile error and replay after an
animation-only change. Check the compressed client size and first operation
time as compiled topics accumulate. A built-in topic should open without
downloading the debugger's C compiler.

## How this fits the existing plans

- [Dijkstra](graphs.md#6-dijkstra) follows BFS and DFS. Keep a worked case
  where a distance improves after discovery. A later puzzle can use that
  case to check its correction count.
- [CRUMBS scoring](visualiser-rewrite.md#follow-ups) waits until after the
  move upstream. Before sharing an implementation with scoring, compare
  the browser and server on fixed inputs, including saved puzzle versions,
  and check that score-only runs agree with the animation.
- Editing built-in C in the browser is separate work. Run user code in a
  worker that can be stopped even if a loop emits no steps. Test cancellation
  and recovery before enabling it.
