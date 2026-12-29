# Structs compiler (v0: BST)

This is the roadmap and v0 spec for the **Structs compiler**: compiling real C
data-structure code into instrumented WebAssembly so one pipeline powers both
the **algorithm visualisers** and the **visual debugger**.

Today, the two halves duplicate work:

- **Algorithm visualisers** hand-code each operation in TypeScript (or Rust for
  the hash table), copy the displayed C into string snippets
  (`codeSnippets.ts`), and maintain brittle line-number tables (`stepLines.ts`
  or hard-coded line arguments). The BST visualiser's own `rotateRight` snippet
  even has an uncompiled typo (`struce node *node`) because the displayed C is
  never compiled.
- **The visual debugger** already compiles real C to WebAssembly with DWARF in
  the browser, rewrites it with `instrumenter/`, and records `Step[]`
  snapshots (`line`, `variables`, `heap`), but its canvas only recognises linked
  lists.

The Structs compiler joins them on one pipeline:

```text
  Built-in visualiser (bst.c)              Student C (debugger / "Edit code")
         │                                               │
         │ build time: local clang                       │ runtime: clang.wasm worker
         ▼                                               ▼
    .wasm + DWARF                                   .wasm + DWARF
         └──────────────────────┬────────────────────────┘
                                ▼
                 Structs instrumenter (Rust / walrus)
                 • line / enter / exit / alloc / null hooks (existing)
                 • memory-read hooks (highlights comparisons & traversals)
                 • structs.visual custom section (schema + displayed C)
                                ▼
                       Instrumented .wasm
                                │
        ┌───────────────────────┴───────────────────────┐
        ▼                                               ▼
  Live session runner                             Single-run recorder
  (visualiser: call insert/delete/                (debugger: run main(),
   rotate/traverse on persistent heap)             existing recordRun)
        └───────────────────────┬───────────────────────┘
                                ▼
                   Step[] (line + stack + heap + reads)
                                ▼
             treeSteps ──► the tree to draw at each step
                                ▼
             Shared visualiser parts (AnimationProducer / SVG.js)
```

**v0 target:** Binary Search Tree (`bst.c`). BST has complete shared drawing
parts (`GraphicalBSTNode`, `BSTAnimationProducer`) and is the main missing
structure in the visual debugger. After v0 ships, we decide whether to move
Linked Lists onto the same pipeline or revisit the debugger's canvas first.

**Out of scope for v0:** Structs CRUMBS (on hold until moving back onto the
main repo; unifying CRUMBS scoring onto compiled `.wasm` comes later), AVL
trees, sorting, hash tables, graphs, and live in-browser "Edit algorithm" on
the visualiser page (unlocked in v1 once the build-time path is proven).

None of the decisions below are final. Change this document when they change.

## Branches & PRs

- `structs-compiler` is the parent branch, created from the fork's `dev` at
  `a17c252c`. Each step is one PR into it.
- Nothing from this plan goes into `dev` until the
  [move to the main repo](move-to-upstream.md) is finished. The move
  fast-forwards the fork's `dev`, so it never picks up this branch. Pushes to
  `structs-compiler` don't deploy.
- Merge `dev` into `structs-compiler` regularly, and never the other way
  before v0 is done.
- When work moves upstream, push `structs-compiler` there with the other
  branches in progress (step 5 of the move) and open its PRs there.
- `structs-compiler` merges into `dev` when the v0 checkpoints below pass and
  the existing BST and debugger e2e suites stay green.

## Overlap with the visualiser rewrite

The [visualiser rewrite](visualiser-rewrite.md) also replaces the BST's
TypeScript algorithms, with Rust in its checkpoint 3. This plan replaces them
with compiled C. Only one of them should ship for BST.

**Decided on 23 December 2026:** compiled C replaces the Rust plan for the BST.
The working version from checkpoint 2 looks the same as today's page for every
operation. The rewrite's BST spec (its 0d) and recordings (0g) are what the new BST
page is checked against.

## Checkpoints

```text
1. Multi-op wasm + schema ──► 2. Tree steps + BST player ──► 3. Compiled BST visualiser ──► 4. BST in visual debugger
```

1. **Multi-op wasm + schema.** `instrumenter/` emits memory-read hooks and a
   `structs.visual` custom section from `//@structs` comments. Vite compiles
   `bst.c` to instrumented wasm, and a persistent Wasm session
   runner invokes exported BST operations on a live heap and records `Step[]`
   per call.
2. **Tree steps + BST player.** A pure function, `treeSteps`, turns an
   operation's `Step[]` into the steps the page shows, each with the whole tree as
   drawn ([details](#6-from-a-run-to-the-steps-the-page-shows-step-2a)). A player
   turns each step and the one before into `BSTAnimationProducer` motions, using
   the existing shared visualiser parts.
3. **Compiled BST visualiser.** The BST visualiser runs `insert`, `delete`,
   `rotateLeft`, `rotateRight`, and `inorder`/`preorder`/`postorder` traversals
   from a session running `bst.c`. `CodePanel` renders the exact C functions from `bst.c`,
   with line highlights driven straight from DWARF. All existing BST e2e tests
   pass without weakening.
4. **BST in the visual debugger.** The same tree drawing
   reads `Recording` from `recordRun` for arbitrary student BST C programs
   (starting with `e2e/programs/bst.c`), auto-inferring the tree schema when
   no `//@structs` comment is present.

## Decisions

### 1. Single source of truth: real C with `//@structs` annotations

- Every compiled visualiser lives in one `.c` file (for v0:
  `client/src/visualiser-src/binary-search-tree-visualiser/c/bst.c`, or a
  top-level `algorithms/bst.c` if shared with `instrumenter/` tests).
- Explicit bindings use standard C line comments so the file always compiles
  unmodified with any C compiler (`clang`, `gcc`, browser `clang.wasm`):
  ```c
  //@structs tree(struct node, value: value, left: left, right: right)
  //@structs op(insert, "Insert", value: int)
  ```
- `CodePanel` shows only an operation's own function, or the ones a
  [`code` annotation](#structs-code) names, without `//@structs` lines. Its text, and the source line each displayed line came from, are in the
  `structs.visual` custom section ([details](#5-instrumenter-extensions-instrumenter)).
- For arbitrary user C in `/debugger`, `//@structs` annotations are optional.
  Without them, the tree's struct and fields are worked out from
  `structs.debug` ([details](#10-finding-the-trees-in-any-c-program-step-4b)),
  and a choice made in the Configure panel wins (step 4c).

### 2. Build-time compilation for built-in visualisers; runtime for user C

- **Built-in visualisers** compile when Vite loads them (step 1c). Importing
  `./c/bst.c?session` gives the instrumented wasm as a `Uint8Array`, in the
  dev server, the production build and Vitest alike. A small Vite plugin
  compiles the file with the browser's own compiler (`@yowasp/clang`, run in
  Node) and the instrumenter, in under a second. So there's no generated file
  to go stale and no extra build step for CI or Docker. The page loads only the
  small finished wasm, never the compiler. A C file that doesn't compile, or
  has an annotation that can't be used, fails the build with the compiler's
  message.
- The plugin uses the same functions a browser could, so "Edit algorithm" can
  build a session from edited C later.
- **User code** (in `/debugger`, and in a future v1 "Edit algorithm" mode on
  the visualiser page) compiles in the browser through the existing
  `clang.wasm` worker + `instrumenter.wasm`, producing the exact same
  instrumented `.wasm` format.
- **CRUMBS:** Deferred for now. When CRUMBS resumes on the main repo, the
  compiled `.wasm` (or a shared C/Wasm core run in `wasmtime` on
  `crumbs-server` and natively in the browser) can become the single source of
  truth for scoring too.

### 3. Renderer convergence: SVG.js (`AnimationProducer`) over Framer Motion

- **Recommendation:** Standardise on the visualisers' **SVG.js
  `AnimationProducer` + shared parts** (`.claude/rules/visualisers.md`) as the
  target renderer for tree steps, rather than expanding the debugger's Framer
  Motion canvas.
- **Why:**
  - **Timeline control:** `AnimationProducer` + `VisualiserController` already
    provide exact play/pause, scrubbing, speed multipliers (`0.5x–2x`),
    step-forward/back, and `stepBounds` / `stepFocus` camera framing. Framer
    Motion in `visualiser-debugger/` fires uncoordinated component tweens
    (`duration: 1.5s` on nodes vs `1.0s` spring on edges) with no scrubbing or
    speed control.
  - **Visual consistency:** `.claude/rules/visualisers.md` requires every
    visualiser to look and move like one app using `canvasTheme` tokens. The
    debugger's Framer Motion canvas hard-codes `#DE3163` edges, black filled
    nodes, and produces edge-detachment artefacts mid-transition when nodes
    move (`drawableEdge.tsx`).
  - **Existing parts:** `GraphicalBSTNode`, `GraphicalSortsElement`, and
    `GraphicalLinkedListNode` already exist and are tested in SVG.js.
- **Migration path:** In v0, the BST visualiser renders through
  `BSTAnimationProducer` (SVG.js). In checkpoint 4, `/debugger` uses the same
  `TreeStep` + SVG.js tree renderer for BST programs (while leaving the
  existing linked-list debugger intact until the post-v0 decision on whether to
  migrate linked lists onto the same renderer).

### 4. Persistent Wasm session for interactive operations (step 1c)

`openSession(wasm)` (`session.ts`, next to `recording.ts`) keeps one program and
its tree alive between operations.

- **The C has no glue code.** An operation's function takes the tree's root
  first, then the arguments its annotation lists, and returns the new root, or
  nothing if the root can't change. The session passes in the current root and
  keeps the one it gets back. A program can also make its own root and take it
  anywhere among its parameters
  ([step 5b](#14-linked_listc-and-a-session-with-a-list-step-5b)).
- The program is linked without a `main` (WASI's reactor model). Every function
  an `op` annotation names is exported, and stdout isn't buffered, so output
  arrives on the step that printed it. A session has no input, so an operation
  that reads some ends in `crashed`.
- `openSession` fails, naming the function, if an operation's function isn't
  exported or takes a different number of parameters than the root plus its
  arguments. It also fails if the wasm has no `structs.visual` section.
- A session has:
  - `visual`: the program's `VisualSection`.
  - `root()`: the tree's root, as its key in a step's `heap`, or `null` when
    the tree is empty. A new session's tree is empty.
  - `call(function, ...args)`: runs one operation and returns
    `{ steps, outputBeforeFirstStep, end, root }`. The steps are what the
    debugger would record for the function: the same `Step`, starting at
    `depth` 0, with the same limits, counted afresh for each call. `end` is
    `{ returned: true }`, or how it stopped: `crashed`, `stepLimit`,
    `timeLimit` or `sizeLimit`, as in a `Recording`. `root` is the root after
    the call. A function that isn't one of the operations, or the wrong number of
    arguments, throws without running anything.
  - `apply(operation, ...args)`: like `call`, without recording
    ([step 3](#8-the-bst-page-on-bstc-step-3)).
  - `snapshot()` and `restore(snapshot)`: save the tree and go back to it. A
    snapshot isn't changed by later operations and can be restored any number of
    times. After a restore, the same calls give the same recordings, addresses
    included.
- **A call that doesn't return changes nothing.** If it crashes or hits a
  limit, the tree is as it was before the call, and the session still works.
  The steps up to that point are returned.
- Each call records on its own: `call` runs synchronously and gives the
  recording back whole. Nothing carries over between calls but the program's
  memory (its heap and globals) and the root, and a call that doesn't return
  puts back both. Two sessions given the same wasm and the same calls behave
  the same, addresses included.

**`bst.c`** (`binary-search-tree-visualiser/c/bst.c`) has all seven operations,
in this order and labelled as the page's narration names them:

| Function | Label | Argument |
|---|---|---|
| `insert` | Insert | `value` |
| `delete` | Delete | `value` |
| `rotate_left` | Rotate left | `value` |
| `rotate_right` | Rotate right | `value` |
| `inorder_traversal` | In-order | |
| `preorder_traversal` | Pre-order | |
| `postorder_traversal` | Post-order | |

- Their code is what the page shows, line for line
  (`e2e/fixtures/visualiser-code/binary-search-trees.json`). It's the hand-written
  page's code, less a typo and a leftover comment that
  [step 6b](#the-special-case-on-the-bst-page) took out.
- The helpers they call, `create_new_node` and `tree_join`, aren't shown.
  `tree_join` makes the smallest node of the right subtree the new root, as the
  page does.
- Rotating a value that isn't in the tree, or a node without the child that
  would move up, reads through NULL and crashes, because the code on the page
  has no check for it. The page checks first and shows the code with no steps. With a
  session, the call ends in `crashed` and the tree doesn't change. Adding the
  check to the C would change the code students see, so that's a separate
  decision for after step 3.

### 5. Instrumenter extensions (`instrumenter/`)

- **Memory-read tracking (`structs.read(address)`, step 1a):**
  - In the program's own functions (the ones the line table covers), every
    `load` and `memory.copy` that clang compiled is preceded by a call to
    `structs.read(address)`. The C library's reads aren't reported.
  - `address` is where the read starts: the load's address operand plus its
    own offset, or the source of a `memory.copy`. `node->left` reports the
    field's address, not the node's.
  - Copying a struct (`*a = *b`) is one `memory.copy` only above 64 bytes. A
    smaller struct, such as a tree node, is copied with several loads, last
    one first, and each is reported.
  - Every such read is reported, including reads of locals, parameters and
    globals. The instrumenter can't tell the heap from the stack, so the host
    picks out the reads it wants.
  - Stores aren't reported here (they have [their own call](#12-a-real-0-in-the-debugger-step-4d)
    since step 4d), and neither is anything the instrumenter itself adds.
  - A read comes after the `structs.line` call of its statement, and in the
    order the program makes them. A read through NULL calls `structs.null()`
    and is never reported.
  - `run.ts` provides the import and passes each read to `onTrace` as
    `{ type: 'read', address }`, with `address` unsigned.
- **Reads in a recording (`step.reads: string[]`, step 1c):** every step lists
  the heap allocations its statement read from, each once, in the order first
  read. A read is recorded as the start of the allocation it falls in, written
  like the keys of `step.heap`, so for a `malloc`ed node it's the node's key.
  - Reads outside the heap, such as of locals, and reads of freed memory are
    left out.
  - A read belongs to the statement that made it. In
    `return 1 + count(n->left) + count(n->right);`, the read of `n->right`
    comes after the first call returns, and is still on that line's step in
    that call. A loop on one line is one step, so that step has the reads of
    every pass.
  - Reads count towards the recording's size limit. Nothing else in a recording
    changes.
  - This gives traversal and comparison highlights
    (`if (value < node->value)`) without highlight calls in the C.
- **`structs.visual` custom section (step 1b):** the instrumenter takes the C
  source along with the wasm, reads its `//@structs` annotations, and adds a
  `structs.visual` section to the wasm it returns.
  - A program with no annotations gets no section. Neither does a program
    with no debug info. The source is also used for
    [stops on a closing brace](#9-no-stop-on-a-branchs-closing-brace-step-4a).
  - An annotation is a `//` comment that starts with `//@structs`, followed by
    a space, a tab or the end of the line, with only spaces before it.
    The same text inside a string or a block comment isn't one. Spaces between
    the parts don't matter, and a label is any text without a double quote.

    | Annotation | Meaning |
    |---|---|
    | `tree(struct node, value: value, left: left, right: right)` | The struct (or a typedef of it) that is a tree node, and its fields for each part. The three parts can be in any order, and all are needed |
    | `root(root)` | The variable that holds the tree's root |
    | `op(insert, "Insert", value: int)` | An operation: the C function shown for it, its label, and the arguments the user gives, in order. Arguments are optional, and `int` is the only type |

    Step 5b adds `list`, `start` and a `root` argument ([details](#14-linked_listc-and-a-session-with-a-list-step-5b)).

  - `tree` and `root` can each appear once, and `op` once per function.
  - The section is JSON. `tree` and `root` are `null` when not annotated, and
    `operations` keeps the order of the annotations:

    ```json
    {
      "tree": { "struct": "struct node", "value": "value", "left": "left", "right": "right" },
      "root": "root",
      "operations": [
        {
          "function": "insert",
          "label": "Insert",
          "arguments": [{ "name": "value", "type": "int" }],
          "code": "struct node *insert(struct node *node, int value) {\n    ...\n}",
          "lines": [14, 15, 16]
        }
      ]
    }
    ```

  - `tree.struct` is the struct's own name, seen through typedefs, which is
    the `typeName` a recording's heap entries have.
  - `code` is the function's definition as written, from the line its return
    type starts on to the line of its closing brace, joined with `\n`.
    Comments inside it stay, and `//@structs` lines inside it are left out. A
    comment above the function isn't part of it, and neither is a prototype.
  - `lines[i]` is the source line that line `i + 1` of `code` came from. DWARF
    lines are source lines, so this maps a step to the line to highlight. A
    step on a line that isn't listed is in code the panel doesn't show, such as
    a helper.
  - An annotation that can't be used is an error naming its line, such as
    `line 3: ...`: an unknown annotation, bad syntax, a missing, repeated or
    unknown part, a struct or field the program doesn't have, an argument that
    isn't an `int`, a function the source doesn't define, a second `tree` or
    `root`, a second `op` for a function, or an annotation with anything else on
    its line. When there are several, the error is for the first line with one,
    except that a missing `array` or `op` is only looked for once every
    annotation can be read.
    `compileAndInstrument` returns it as a failed compile.
  - Only the source has to define an operation's function: a prototype or a
    call doesn't count, and the compiled program may have dropped it.
  - Not checked here: that `root` names a real variable, and that an
    operation's function is exported and takes the right parameters.
    `openSession` checks the function (step 1c). Nothing needs `root` yet: a
    session keeps the root itself, and the debugger finds each tree's root from
    its nodes ([step 4b](#10-finding-the-trees-in-any-c-program-step-4b)).
  - A name starts with a letter or `_`, as in C (checked since step 1c).
  - `readVisualSection(module)` (`visualSection.ts`, next to
    `debugSection.ts`) returns the section, or `null` when there is none.
- **Backward compatibility:** Existing debugger programs without `structs.visual`
  record and show exactly what they do today. `structs.read` is always
  imported, so every host has to provide it, even if it ignores it.

### 6. From a run to the steps the page shows (step 2a)

`treeSteps` in `client/src/Services/compiler/treeSteps.ts` is a pure function.
It turns one operation's run into the steps the BST page shows, each with the
whole tree as drawn:

```ts
export type NodeTone = 'plain' | 'outline' | 'lit' | 'red';

export type DrawnNode = {
  /** The node's address, as its key in a step's `heap`. */
  key: string;
  value: number;
  /** Its place in the in-order row, from 0. */
  column: number;
  /** 0 for the root. */
  depth: number;
  tone: NodeTone;
};

export type EdgeEnd =
  | { at: 'node'; key: string }
  /** Points where a missing child would be. */
  | { at: 'missing' }
  /** Points at the empty place a freed node left. */
  | { at: 'gap'; column: number; depth: number };

export type DrawnEdge = {
  /** The parent's key. */
  from: string;
  side: 'left' | 'right';
  end: EdgeEnd;
  lit: boolean;
};

export type TreeStep = {
  /** The line of the operation's `code` to highlight, from 1. */
  line: number;
  /** By column. */
  nodes: DrawnNode[];
  /** By the parent's column, left before right. */
  edges: DrawnEdge[];
};

export const treeSteps = (
  run: OperationRun,
  operation: VisualOperation,
  tree: VisualTree
): TreeStep[] => { ... };
```

Whole trees, not a list of drawing commands, because that is what the page's
recordings hold, so the two can be compared step by step. The player (2b) works
out the motions from each step and the one before.

**Why not show every line C runs?** Inserting 15 into a full tree
of 7 nodes takes 8 steps on the page, where C stops on 23 lines. The rules below
give the page's steps. None of them names an operation. They draw the
same trees as the page in all 63 of its recordings. Rules 8 to 10, and the moves in
rule 7, came with the [AVL tree](#20-avlc-and-its-steps-step-7a), and no BST operation
uses them. One line it highlights differently is kept apart, as a
[special case](#the-special-case-on-the-bst-page).

**What it reads:**

- **Stops** are the run's steps in the operation's own function, except those on
  a line that is only `}` or `return;`. A step in a helper function isn't a stop.
  What a helper changes counts for the line that called it.
- A **call** is one activation of the operation's function. Its **node** is the
  value of the operation's first parameter, which is always the root for the
  first call. The parameter's name is the first variable in the run's first step.
- A call's **returning line** is its last stop, if that line returns a value. It
  can be `return node;` or `if (node == NULL) return node;`.
- The **tree before** is the first step's heap from the first call's node. The
  **tree after** is the last step's heap from `run.root`. Heap entries of other
  structs are ignored.
- The **wanted value** is each call's first argument, if the operation has one. Its
  name is the second variable in the run's first step, since the annotation's name for
  it can differ from the C parameter's. A call can want something else than the one
  that made it, as when a delete goes on to remove the successor.
- A run that didn't return gives no steps, because the session undid it. That
  matches the page, which plays nothing for a rotation it can't do.

**What is drawn** starts as the tree before, all plain, and each step adds to it.
Tones and lit edges stay until the last step, unless a move (rule 7) or leaving a node
(rule 10) turns them plain sooner. A lit edge belongs to its parent and
side, so it stays lit when that side points at another node.

**A stop gives a step when its line does one of these:**

1. **Enters a node.** On the first stop of a call whose node isn't NULL, the node
   gets an `outline`. If it holds the wanted value it is `lit`, or `red` when the
   tree after is the same as the tree before.
2. **Prints.** The call's node is `lit`.
3. **Picks out a node to move.** The line gives one of the call's variables a node
   that isn't the call's own, and later lines of the same call, before it
   recurses or returns, change that node's links. That node is `lit`. This is
   `new_root = node->right` in a rotation.
4. **Walks to a child.** The line calls the operation on the node's left or right
   child, and that edge is `lit`.
   - If the child is missing and has been filled once the line is done, the edge is
     lit and its end is `missing`.
   - If the child is missing and stays so, the step draws nothing new, as a
     traversal's does. There is no step at all if the call for the missing child has
     a returning line, as `delete`'s does. The latest step's line doesn't move
     either.
5. **Creates a node.** The whole tree is drawn with the new node in it, `lit`, and
   the nodes at their new places. That is the tree once the line is done, or after the
   operation if the new node isn't linked to the rest yet.
6. **Frees a node.** The node and its edges go, lit or not. Everything else stays where it is.
   The edge that led to it goes too if its parent has no child on that side once the
   call has returned. Otherwise its end is a `gap` at the freed node's place.
7. **Changes a link** in any other way. The edges follow the links and the nodes
   stay where they are. A link that a line changes only by storing what its
   recursive call returned doesn't count: that is part of the last step.
   - If a helper made the change, and the nodes on the heap still form one whole tree
     once the line is done, it's a **move**, such as a rotation. The tree is laid out
     again, and the highest node that moved and everything below it turn plain. The
     nodes above keep their tones, and so does the edge that leads to it. `tree_join`
     isn't a move, because the node about to be freed still points into the tree.
8. **Changes a value.** The node shows the new one, and keeps its tone.
9. **Finds a node through a helper.** The line gives one of the call's variables a
   node, through a helper that changes nothing, such as `find_min(node->right)`. This
   gives one step for each node on the way down from the one the helper is given: an
   `outline` and the edge to the next one `lit`, and the last node `lit`. That can be
   the node the helper was given.
10. **Looks back on the way up.** This is for calls that, after recursing, run a line
    that calls a helper but doesn't recurse, create a node or return. In `avl.c` that is
    `update_height(node)`. It doesn't apply when the tree after is the same as the tree
    before.
    - A test that holds, so that C goes on to the very next line, lights a node. It's
      the node the next line moves, if it is a move, or else the call's own. An `if`
      with its body on the same line lights nothing.
    - Returning without a move leaves the call's node: it and the edges to its children
      turn plain. The edge that leads to it stays as it is.

A line can do several of these, and still gives one step, except for 9.

For 5 and 7, a returning line is done once its caller has stored what it returned.

**Lines that do none of them** move the latest step's line to their own, if this
same call drew that step. So an insert's step for entering a node is on the
comparison it ends up at (line 5 or 7), not on `if (node == NULL)`. These stops
move nothing:

- a call's returning line;
- one after the call has recursed, since C is on its way back up.

**The last step** draws the tree after, all plain. For its line, look at the stops
that come after the latest step, or at all of them if there are no steps yet. It
is the first returning line among them, or the latest step's own line if there is
none. If there is no such line either, the run gives no steps. There is no last step
if the latest one was a move or left a node (rule 10) and already looks the same.

**Limits for now.** Until step 4, this only reads C we write for a page, and
`bst.c` keeps to all of these. C that doesn't gets missing or wrong steps, not an
error:

- Node values are numbers.
- An operation has to recurse to show its walk. A loop's created, freed and
  relinked nodes are still drawn.
- It calls itself directly, not through a helper, and at most once on a line, as
  in `count(n->left) + count(n->right)`. Steps don't say which call they belong to,
  so two calls that follow each other look like one.
- A line that recurses does nothing else that the page shows after the call
  returns, such as passing the result to a helper that prints.
- A test only counts as holding (rule 10) if its body starts on the very next line, so
  not after a `{` on a line of its own, or a comment.
- It creates at most one node, and no line frees a node and creates another that
  gets the same address.
- Its closing `}` is on a line of its own. Every `return` also stops there, so on
  `return node; }` that would look like a second `return`.
- Its first line isn't inside a nested block that declares variables, since those
  come before the parameters in a step.

Step 4 runs users' C, so it has to lift these or detect them. Working out the
tree's struct for C with no annotations moves there too, as the first step that
needs it.

#### The special case on the BST page

The BST page doesn't use `treeSteps` directly. It uses `bstSteps` in
`client/src/visualiser-src/binary-search-tree-visualiser/c/bstSteps.ts`, which
takes the same three arguments, calls `treeSteps`, and changes one step.
`treeSteps` itself has no special cases, so step 4 and other trees don't pick it up.

| When | What the page shows | What C gives | Handled in |
|---|---|---|---|
| `delete` finds the node | The step is on `} else {` | With no child or one, the line that picks the case, such as `new_root = NULL;`. With two, the last check, `} else if (node->right == NULL) {`. C doesn't stop on `} else {` as it enters that branch | `findOnElse` in `bstSteps.ts` |

It's kept because C's own line changes with the node's children, while `} else {`
always says the same thing: neither comparison held, so this is the node.

`bstSteps.test.ts` checks every step of the page's 63 recordings with no
differences allowed, and that this changes only the deletes that find their value.
`bst.test.ts` checks the code.

**Dropped in step 6b.** The compiled page first had to look exactly like the
hand-written one, which took four more:

| What the page showed | What it shows now |
|---|---|
| `insert` of a value already there: the red step stayed on the line that walked to the node, or on no line at the root | `else if (value > node->value)`, the comparison that failed |
| The same insert ended on the plain tree twice | Once |
| A leftover comment from a 2025 event in `delete`'s code, `// DOD{...}` (#762) | No comment, so every later line is one higher up |
| A typo in `rotate_right`'s code, `struce node *node` | `struct node *node` |

### 7. Playing the steps (step 2b)

`BSTStepAnimationProducer`
(`binary-search-tree-visualiser/animation-producer/BSTStepAnimationProducer.ts`)
plays `bstSteps`' steps on the drawn tree, and the result has to look exactly like
today's page: the same drawing at every moment, the same step times, and the same
highlighted line.

```ts
export default class BSTStepAnimationProducer extends BSTInsertAnimationProducer {
  /** `tree.root` is the tree as drawn. It holds the new tree once `play` returns. */
  constructor(tree: BSTRoot);
  /** Adds one operation's steps to the timeline. Can be called again for the next one. */
  play(steps: TreeStep[]): void;
}
```

The caller shows the code first, with `renderCode(operation.code)`. The BST page uses
it from [step 3](#8-the-bst-page-on-bstc-step-3).

It extends the insert producer because that has `createAndLayoutNode` and the
count of nodes passed. It adds no shapes, colours or durations: every motion below
is an existing method.

**Matching keys to the drawing.** A step names nodes by address, and the drawn
tree has `GraphicalBSTNode`s. They're matched by value, which is unique in a BST.
A key whose value isn't drawn is a new node (`GraphicalBSTNode.from`). The root is
the node at depth 0.

**From two steps to motions.** Each step is compared with the one before it, and
the first with the tree at rest. A step plays as one or more **phases**, one after
another, and "Next step" stops only after the last.

| What changed | Motion | Existing method |
|---|---|---|
| A node's tone | Fade to outline, lit or red | `halfHighlightNode`, `highlightNode`, `halfHighlightNodeRed` |
| An edge is lit | Fade to lit, and appear if it was hidden. An edge already drawn only changes colour: setting its opacity again would make a step differ from today's | `highlightLine`, with `create` only for a hidden edge |
| A node is new | Appear at its place, and the whole tree moves to its new layout with it | `createAndLayoutNode` |
| A node is gone | It and its own edges fade out | `freeNode` |
| An edge is gone, but its parent isn't | It fades out | `hideLine` |
| An edge points somewhere else | Its line moves there | `updateLine` |
| An edge is there that wasn't, unlit | Its hidden line is put in place, then fades in: two phases | `updateLine`'s plot over 1 ms, as `assignNewRootLeftPointerToOldRoot` does, then `showLine` |
| Nodes changed places | The whole tree moves to its new layout, edges included | `updateBST` |
| No tone or lit edge is left, even if there was none before | The whole tree fades to plain | `unhighlightBST` |
| Nothing, with some tones or lit edges | The step keeps its time: the tones it has are set again | The tone methods above |

How they combine:

1. Changes play together in one phase, except for 2 and 3.
2. **Edges changed by one line, with no node moving,** play one after another, from
   the rightmost parent to the leftmost, and a parent's right edge before its left.
   This is `tree_join`, whose three links play in turn. Edges that go because their
   node was freed aren't part of this: they fade with it.
3. **The step after a node was freed** closes up the tree first (`updateBST`, even if
   nothing has to move), then plays the rest, if there is any, as a second phase.
4. An empty tree has nothing to fade, so its step is only the change of line.
5. A step's line is highlighted along with the motions of its first phase, if it
   isn't already. It only gets a phase of its own when the step has no motions.

**Beside the drawing**, as an insert has today:

- `nodesPassed` goes up by one when a node that isn't new is first given a tone.
- The stage's target bounds are the layout with the new node, from the step that
  gives the new node's parent its first tone, or from the step that creates it if
  it has no parent. Other steps leave them as they were. Finding that step means
  looking ahead to the one that creates the node.

**Checked against the hand-written page.** Until step 6b, a test played the hand-written `GraphicalBST` and this
producer side by side in jsdom, for the page's 63 recordings and for random trees,
runs of several operations, and `insertAll`. At moments all through each
animation, everything visible had to be the same: every circle, label, edge and
arrowhead, with its place, colour and opacity. So did the step times, the duration,
the highlighted line, the stage's bounds, and an insert's count.

### 8. The BST page on `bst.c` (step 3)

`GraphicalBST` runs `bst.c` for every operation, and plays it with
`BSTStepAnimationProducer`. What a user sees doesn't change. Everything outside
`binary-search-tree-visualiser/` stays as it is, apart from one new session method,
and so do the e2e tests. Structs CRUMBS draws its trees with the same class, so it
gets this too, with no change of its own.

**What needs the C and what doesn't.** Loading, generating, clearing and sharing a
tree only draw it, so they work as before and the page appears at once. Only an
operation needs the program.

**Opening the program.** `c/bstProgram.ts` opens `bst.c?session` once for the app,
at the first operation. It opens synchronously, in about 1 ms, so there is nothing to
wait for. That matters to CRUMBS: it replays a saved try, or joins another tab's run,
as soon as its stage is drawn, and drops a run that the stage refuses.

```ts
export type BstOperation =
  | 'insert' | 'delete' | 'rotate_left' | 'rotate_right'
  | 'inorder_traversal' | 'preorder_traversal' | 'postorder_traversal';

export type BstProgram = {
  /** The operation's C, as the code panel shows it. */
  code(operation: BstOperation): string;
  /** Runs `operation` on the tree that inserting `values` in order builds. */
  run(operation: BstOperation, values: number[], ...args: number[]): TreeStep[];
};

/** Opens bst.c the first time it's called. Throws if the browser can't, and the next call tries again. */
export const openBst: () => BstProgram;
```

So `openSession` is synchronous too, and throws where it used to reject. Chrome once
refused to compile more than 4 KB of wasm synchronously on a page's main thread, and
[raised that to 8 MB](https://chromium.googlesource.com/chromium/src/+/d1a1a8fdd9b28feaf5d3accc0578092444a1083e).
`bst.c` is 64 KB. If a browser still refuses, `GraphicalBST.validateOperation` returns
"Couldn’t load the C code. Try again.", which the page shows under the boxes, and
nothing else changes.

**Running an operation.** `run` restores the empty tree, inserts the drawn tree's
values in preorder (`GraphicalBST.data`), which builds the same tree, and then
records the operation. So the C tree can't differ from the drawn one, whatever drew
it: a link, Clear, a theme switch that replays the run, or an earlier operation.

Those inserts aren't shown, so recording them is wasted work: it takes 3.4 s for a
link with 99 values in sorted order. A session gets a second way to run an operation:

```ts
/**
 * Runs one operation like `call`, but records nothing. The tree, the addresses and
 * what a later `call` records are the same as after `call`. The same limits and
 * errors apply, except the recording's size, and an operation that doesn't return
 * changes nothing.
 */
apply(operation: string, ...args: number[]): OperationEnd;
```

An operation that doesn't return is a bug in `bst.c`, so `run` throws, naming the
operation and how it ended, such as "crashed".

**What the page checks first**, because the C would dereference NULL: a rotation of
a value that isn't in the tree, or of a node without the child that takes its place
(right for `rotateLeft`, left for `rotateRight`). As today, it shows the code, plays
nothing and leaves the tree alone.

**`insertAll`** plays each value's insert on one producer, one `play` per value.

**What goes.** `GraphicalBST`'s hand-written operations, `insertValues`,
`BSTDeleteAnimationProducer`, `BSTRotateAnimationProducer`, and the insert, delete and
rotation snippets. The traversals and their snippets stay, because the AVL tree uses
them. `BSTInsertAnimationProducer` stays without `renderInsertCode`.

**The page as it was, for the tests.** The hand-written BST moved to
`client/src/test/handWrittenBst/` unchanged, and only tests used it. It was what "exactly
like today's page" was checked against: 2b's side-by-side tests played it against the
producer, and step 3's played it against the new `GraphicalBST`. Step 6b deleted it, since the
page is now meant to look different.

### 9. No stop on a branch's closing brace (step 4a)

When an `if` branch that has an `else` ends, clang jumps over the `else`, and the
line table puts that jump on the branch's closing `}`. So the debugger stops there,
usually on `} else {`, after the branch and before the line that follows. Nothing of
the user's runs on that stop, and it looks as if the `else` branch is about to run.
The GDB recording of `e2e/programs/bst.c` goes from line 18 straight to line 22
(`e2e/fixtures/gdb-steps/bst.json`).

The instrumenter marks a statement `"onlyJumps": true` in `structs.debug` when its
first instruction is an unconditional branch (`br`) and its row in the line table
points at a `}` in the source. The recorder notes where the program is, but makes no
step for it.

It still calls `structs.line`, and the recorder still counts it towards the statement
and time limits. An endless loop can have no other call: clang makes one from a
backward `goto` into a branch that has an `else`.

Everything else keeps its stops:

- `break;`, `continue;` and `goto` are also only a jump, but their row points at the
  keyword.
- `} else if (x == 1) {` is still a stop when its condition is checked, and
  `} while (x);` when the loop is.
- A function's closing `}` is still a stop where it is one today, because it returns
  instead of jumping.

Code after the `else` on the same line, as in `} else { x = 2; } y = 3;`, has no row of
its own, so it has no stop when the branch above ran. Before, the stop on `}` covered it.

With no source, or a row that points outside it, nothing is marked. A `#line`
directive makes rows point at the wrong place in the source, so stops in a program
that uses one can be off.

Not part of this step: after `continue;` in a `while` loop, the debugger goes straight
to the body, with no stop on the condition. It was like that before.

The BST page doesn't change. `treeSteps` used to ignore these stops with a rule of its
own, which isn't needed any more.

### 10. Finding the trees in any C program (step 4b)

Two pure functions in `client/src/Services/compiler/` work out what the debugger will
draw. Nothing calls them until [step 4c](#11-trees-in-the-debugger-step-4c), so nothing on the page changes in this step.

**`findTrees(debug, annotated)`** (`findTrees.ts`) takes a program's `DebugSection` and
the `tree` of its `structs.visual` section (or `null`), and returns a `VisualTree[]`: each
struct that is a tree node, once, in the order of `debug.types`. When two functions each
define a struct with the same name, it's the first that is a tree node, because a recording
only has the name.

- A struct is a tree node when it has a left link, a right link and a value. A `union` never
  is one, because its fields share the same memory.
- A **link** is a field that points to the struct itself, seen through typedefs and
  qualifiers, so `Tree left;` counts with `typedef struct node *Tree;`.
- The left and right links are told apart by their names, ignoring case. A left link's
  name becomes the right link's when `left` in it is replaced with `right`
  (`left`/`right`, `leftChild`/`rightChild`, `p_left`/`p_right`), or its first letter `l`
  with `r` (`l`/`r`, `lchild`/`rchild`). With several pairs, it's the one whose left link
  is declared first. The right link may be declared before its left.
  An `lchild` with no `rchild` isn't a left link.
- Any other links are ignored, such as `parent`. Two links with other names aren't a tree:
  `prev` and `next` are a doubly linked list, which the debugger draws as a list today. An
  annotation can still name them.
- The **value**, seen through typedefs and qualifiers, is the first field that is an integer,
  `char` or floating-point number. With none, it's the first array of `char`, signed or not.
  With neither, it's the first `enum` or `_Bool`, which are usually flags about the node,
  such as a red-black tree's colour. A struct with none of these isn't a tree node. So
  `int height; int key;` picks `height`, and needs an annotation or a choice in the panel.
- The annotated struct uses its annotation instead, in the same place in the order.
  Others are still worked out.

**`drawForest(heap, trees)`** (`drawForest.ts`) takes a step's `heap` and those trees, and
returns every tree on the heap at that step, laid out:

```ts
type Forest = {
  /** By column. */
  nodes: { key: string; value: Value; column: number; depth: number }[];
  /** By the parent's column, left before right. */
  edges: { from: string; side: 'left' | 'right'; to: string }[];
};
```

While a program runs, its nodes often aren't one tidy tree: a new node isn't linked yet, a
rotation leaves a node with two parents for a line, and a bug can make a cycle. Every node
is drawn at every step, exactly once.

- **Nodes:** every heap entry whose struct is one of `trees`. `value` is the value field as
  the recording has it. Nodes on the stack aren't drawn, as today.
- **Edges:** every link to a node of the same struct, including the second link to a shared
  node, a link back up a cycle and a link to the node itself. NULL, a freed node's address
  or any other address has no edge.
- **Roots:** a node that no other node links to. A cycle that nothing outside it leads into
  has no such node, so its root is its node with the lowest address.
- **Trees:** each root takes the nodes it reaches, starting with the root that reaches the
  most (counted before any are taken), then the lowest address. A node already taken stays
  where it is. So a new node whose memory still holds an old link doesn't pull part of the
  tree over to itself.
- **Places in a tree:** columns in order (left subtree, node, right subtree), as on the BST
  page, and a depth from 0 at the root. A node that can be reached in two ways is placed
  where a walk from the root, going left before right, first meets it.
- **Order of trees:** trees that took two or more nodes first, then single nodes. Within
  each, the tree holding the node with the lowest address comes first. So a new node appears
  to the right of the tree, and the tree doesn't move. One empty column separates two trees.

One long branch can have thousands of nodes, so neither function recurses over nodes. The
one slow case is thousands of roots that all link into the same long branch, because each
root's nodes are counted separately: 2,500 roots over 2,500 nodes take about half a second.

**Not found yet:** a tree whose only value is a `char *` (the recording has its address, not
its text), children in an array (`struct node *child[2]`), links named like `child_l` and
`child_r`, and an annotated `typedef struct { … } Node;` with no name of its own.

### 11. Trees in the debugger (step 4c)

`/debugger` draws the trees of the program it's stepping through, with the same nodes,
edges and motions as the BST page. Linked lists are drawn as before, in the same places.

**Agreed on 24 December 2026:**

- A program with both a tree and a list shows them on one canvas, the tree above the list,
  with the one zoom and lock.
- A node holding a real 0 shows `??`, as lists do, until the recorder can tell it from a
  value that was never set. That's [step 4d](#12-a-real-0-in-the-debugger-step-4d), for trees
  and lists together.
- A `char` value is shown as C writes it, `'a'`, in trees only.
- The Configure panel gets a "Binary Tree Node" role.

**What the page is told.** A `TypeDeclaration` gets an optional `tree`, for a struct that
could be drawn as a tree. The recorder adds it, because only the recorder has the types:

```ts
type TreeField = { name: string; typeName: string; isChar: boolean };

type TreeOptions = {
  /** Fields that can be the value: numbers, `char`, enums, `_Bool` and arrays of `char`. */
  values: TreeField[];
  /** Fields that point to the struct itself. */
  links: TreeField[];
  /** What findTrees picked, or null when it's not a tree node by itself. */
  found: { value: string; left: string; right: string } | null;
};

type TypeDeclaration = { typeName: string; fields: …; tree?: TreeOptions };
```

- `treeOptions(debug, annotated)` in `findTrees.ts` returns a `Map` from the struct's name
  to its `TreeOptions`. A struct is in it with at least one value and two links, seen through
  typedefs and qualifiers. Fields are in the order they're declared. A `union` never is.
- `annotated` is the `tree` of the program's `structs.visual`, or `null`. A field it names is
  always in the options.
- `isChar` is true for plain `char`, also through a typedef or `const`. `signed char` and
  `unsigned char` are usually small numbers, so they stay numbers.
- Only the declaration with the struct's own name (`struct node`) gets `tree`, not a typedef
  of it, because the heap has the struct's own name.
- `tree` is left out, not `null`, for every other struct.

**Which structs are drawn, and as what.** The store's `typeAnnotation` is the only record of
it, and the panel shows what's there. `structRoles.ts` in `Component/Configuration/` has the
rules as pure functions:

```ts
/** What a struct is drawn as when the program is compiled. Null: not drawn. */
defaultAnnotation(type: TypeDeclaration): DataStructureAnnotation | null;
/** The struct drawn as `role`, with its first choice of fields. Null: it can't be. */
annotationFor(type: TypeDeclaration, role: StructRole): DataStructureAnnotation | null;
```

- The default is a tree when `tree.found` is set, else a list when
  `findLinkedListFieldCandidates` finds one, else nothing. So `prev` and `next` stay a list.
- **What a list's node shows.** A struct with a pointer to itself has a `list` in its declaration: the fields
  "Node Data" offers, `values`, and the one it starts on, `value`. Types are seen through typedefs and qualifiers.
  `values` has every number, `char`, `_Bool`, enum, array of `char`, pointer and struct, in the struct's order. `value` is
  the first of these there is: a number, a `char` or an array of `char`; a `_Bool` or an enum; any other field that
  isn't a pointer to the struct itself; the first of `values`. So a node shows an address only when it has nothing
  better. A number of 16 bytes, such as a `long double`, can't be read, so it counts as any other field. A `char`
  behind a typedef is shown as a character. Until 28 December 2026 a type had to be written `int`,
  `float`, `double`, `char` or as a pointer or a struct, and the first such field was picked. With `Item value` or
  with `next` first, that was `next`.
- `StructRole.BinaryTree` is `'Binary Tree Node'`. Its first choice of fields is `tree.found`,
  or else the first value and the first two links.
- `addTypeDeclaration` adds the declaration and its default annotation in one update, before
  the first step arrives. Until now the panel did it after the first drawing, and not at all
  while its tab was closed.
- The panel shows a select for "Node Data", "Left Child" and "Right Child". Picking for one
  child the field the other has swaps the two.
- Picking a role the struct can't have draws nothing for it and says "No possible binary tree
  annotation can be made", in the list's words.
- **"Not Visualized" now works.** Today the struct is still drawn after picking it, because
  only the panel's own copy changes. It works for lists too.
- As today, a change redraws the latest step, not the ones before it (changed in [step 5f](#18-the-debuggers-lists-on-the-list-pages-parts-step-5f), which recomputes every step).

A pointer variable's role reads "Binary Tree Node" when it points to a tree's struct, by its
type or by where it points. When neither says, it reads that if the program has trees and no
lists. A variable counts as a pointer by its value being an address, so `Tree t` with
`typedef struct node *Tree;` gets its name drawn like `struct node *t`. Lists get this too:
today `List l` has no name.

**What's drawn at a step.** `drawTrees(programState, annotation)` in
`Component/Visualizer/Trees/` is pure. It returns `undefined` when no struct is a tree:

```ts
type DrawnTrees = {
  nodes: { key: string; label: string; x: number; y: number }[];
  edges: Forest['edges'];
  /** The variables pointing at a node, in the order the step's `variables` has them. Only nodes with one. */
  names: { key: string; names: string[] }[];
};
```

It's `drawForest`'s forest with labels, names and places. A parse gives it as `trees`, beside
the list's graph.

- **Labels:** `??` for a value of 0 or none, as lists do (only for one that isn't set, since
  [step 4d](#12-a-real-0-in-the-debugger-step-4d)). `'a'` for a `char` from 32 to 126,
  with `'\''` and `'\\'` escaped. `'\n'`, `'\t'` and the other escapes C has a letter for. Any
  other `char` is its number. Everything else is its value as recorded. An `int` or an address
  is written in full. A longer decimal is rounded to about 8 characters, and any other longer
  text is cut there with `…`. Hovering a node whose label is shortened, or as small as four
  digits, shows the whole value (`Util/fitLabel.ts`, for trees and lists).
- **Names:** every labelled pointer variable of the current function that points at a drawn
  node. A pointer to anything else has no name.
- **Places,** in the tree parts' own units: 64 across for a column, 75 down for a depth, as on
  the BST page. The first column is at x = 100, which is 200 on the page, over the first node of a list.
  - With no struct drawn as a list, a root is at y = 0.
  - With one, the deepest row is at y = −100 and roots are above it, so a list never moves
    for the tree. It goes by what the structs are drawn as and not by what's on the heap, so
    the tree doesn't jump when the first list node appears.

**How it's drawn.** `TreeLayer`, a `<g>` at scale 2 as the first thing in `SvgComponent`'s
`<svg>`, so its nodes are the size of a list's. Lock, pan, zoom and the scale bar work on both.

- The view is centred on the middle of the box around every node, of trees and lists. With no
  tree on the canvas it's the average of the list's nodes, as today (changed in [step 5f](#18-the-debuggers-lists-on-the-list-pages-parts-step-5f) to the middle of the box for list-only views too).
- The `<g>` starts with an empty `<defs>`. svg.js puts arrowheads in the first `<defs>` of the
  `<svg>`, which would otherwise be a list pointer's, and React removes that one with it.
- Colours are `canvasThemes` for the debugger's own light or dark mode. Changing the mode
  redraws the step in the new colours with no motion.
- The debugger imports Fredoka, and `loadFonts` loads it, so names and values don't change
  font on their first step or offline.

**Motion between steps.** `Component/Visualizer/Trees/GraphicalForest.ts` draws into the
current canvas target:

```ts
class GraphicalForest {
  /** Plays from what's drawn to `trees`. Undefined is the same as no trees. */
  show(trees: DrawnTrees | undefined): void;
  /** Ends any motion that's running, with everything where it was going. */
  finish(): void;
  /** Draws the last step shown from nothing, with no motion, in the current theme. */
  redraw(): void;
}
```

`show` finishes any motion still running, compares what's drawn with the new step by key, and plays the difference as one phase through a
`VisualiserController` at its default speed, the BST page's 1×. The same comparison serves
stepping forward, back, and jumping on the slider.

| What changed | Motion | Existing method |
|---|---|---|
| A node is new | It fades in at its place | `createNode` |
| A node is gone | It, its edges and its names fade out. They leave the page by the next `show`, or at `finish` | `freeNode` |
| A node moved | It moves, with its names | `updateNode` |
| An edge is new | Its hidden line is put where its two ends are now, then fades in as it moves with them | `showLine`, `updateLine` |
| An edge is gone | It fades out | `hideLine` |
| An edge points somewhere else, or an end moved | Its line moves | `updateLine` |
| A value changed | The label changes at once, as in lists | none |
| Nothing | Nothing plays | |

Nothing is highlighted: the editor's highlighted line shows where the program is.

**Pointer names.** New, as agreed (see [the parts](#drawn-elements-and-motions-clauderulesvisualisersmd)).
18 px, weight 600, in `pointerLabelColor`, centred above the node with the last name's baseline
34 above the node's centre and 20 between baselines.

- The first in `names` is on top. There are no commas.
- A node under a parent has the parent's edge coming in at one side. When the widest name
  reaches more than 18 past the node's centre line, the whole stack moves away from that side
  until it reaches exactly 18. A root's names are always centred. A name's width is its
  `getBBox().width`.
- Long names on neighbouring nodes can meet. The names of the node to the right then go up,
  20 at a time, until they're clear of every name to their left, with 6 between them.
- A name fades in and out like a node, and moves to its new node when its variable does, all
  in the 400 ms of the node moves it goes with. Names are matched by variable name.

**Known limits:** a tree wider or deeper than the pane needs unlocking and zooming out, as a
long list does. A node's link to itself is hidden behind the node. A link back up a cycle, or a
second link to a shared node, can cross other nodes and names.

`treeParser.ts`, which nothing used, is removed.

**Checked by:**

- Vitest: `treeOptions` on compiled C; `structRoles`; the store and the panel; `drawTrees` on
  every step of recorded programs; `GraphicalForest` in jsdom, going forward, back and jumping,
  with the page after each show equal to drawing that step from nothing.
- Playwright: every node, edge and name of `bst.c` at chosen lines, a tree beside a list,
  letters, each role in the panel, both modes, and the existing every-step comparison with GDB.
- Screenshots with long and stacked names, and a video beside the BST page.

### 12. A real 0 in the debugger (step 4d)

`/debugger` shows `??` on a node for a value of 0, because a recording can't tell it from one
that was never set: fresh memory in wasm is all zeros. The recorder now knows which memory has
been written, so `??` means "not set yet" and nothing else.

| The node's value | Before | Now |
|---|---|---|
| Never set since `malloc` | `??` | `??` |
| Set to 0 (`n->value = 0`, `scanf`, `memset`, `calloc`) | `??` | `0` |
| Never set, in memory reused after a `free` | Whatever was left there, such as `5` | `??` |
| A `char` set to `'\0'`, in a tree | `??` | `'\0'` |
| A `char` array never set | `""` | `??` |

**Reporting writes (`structs.written(address, size)`).** Called before each `store`, and for
the destination of each `memory.copy` and `memory.fill`, after its NULL check. For a copy that's
after the check of its source too, so a write that crashes there isn't reported.

- It's called in every function, the C library's too, unlike `structs.read`. `scanf` and
  `strcpy` write to a node from inside the library.
- `address` is the store's address plus its own offset. `size` is the number of bytes: 1 to 16
  for a store, and the length of a copy or fill.
- A write below the first value of `__stack_pointer` isn't reported. The stack is below it, and
  most writes at `-O0` are to locals. Globals and the heap are above it, so writes to globals
  are reported too.
- The fill of a function's frame, and anything else the instrumenter adds, isn't reported.
- `calloc` reports the whole allocation as written, right after its `structs.allocated`.
  Memory from `calloc` is 0 by definition.
- `run.ts` provides the import and passes each on to `onTrace` as
  `{ type: 'written', address, size }`, both unsigned. It also passes one for what it writes
  itself for `fd_read` and `random_get`, wherever that is, since `fread` can have it write
  straight to a node.

**In a recording.** A heap entry's field that isn't set has `unset: true`. Any other field has
no `unset`, so nothing else in a recording changes:

```ts
type HeapField = { typeName: string; value: Value; unset?: true };
```

- A field is unset when none of its bytes were written since its allocation was made. A string
  written part way is set.
- Only the fields of the entry itself are marked. A struct inside one is set or unset as a whole.
- `value` is what's in memory, as before, also when it's unset. Arrows and the heap walk go by
  it as they do today.
- `free` and then `malloc` of the same memory starts again with nothing written.
- `realloc` keeps what was written, moved or not, up to the smaller of the two sizes. Bytes it
  adds aren't written.
- A step has the state before its line runs, like its values. So after `n->value = 0;` the next
  step has it set.
- An entry whose `unset` changes is a new object, even when its value is the same.
- Only `recordRun`, the debugger's recorder, adds it. A session's steps never have `unset`:
  the BST page draws what its operations finished, and its recordings stay as they are.

**In the drawing.**

- `drawForest` gives an unset value as `null`, and `drawTrees` and the list's labels show `??`
  for `null` only.
- 0 is `0`, and `0.0` and `-0.0` too. In a tree, a `char` of 0 is `'\0'`, as C writes it.
  In a list it's `0`, as a list shows every `char` as its number.

**The canvas.** The browser tests for zooming and panning found two bugs that were already
there, fixed with this step:

- Locking the view after a drag left it off centre by the first drag, because dragging changed
  the centre it goes back to.
- Every turn of the wheel logged an error, because the page tried to stop the browser's own
  scrolling from a listener that can't. It never worked, so it's gone.

**Known limits:** copying an unset value, by assignment or `memcpy`, sets the copy. Bit-fields
that share bytes are set together. Unset pointers are followed as today, so one left over in
reused memory can still draw an arrow.

**Checked by:**

- `cargo test`: the import, and which stores, copies and fills are reported, in the library too.
- Vitest, recording real C: each row above, `scanf`, `fread`, `memset`, `calloc`, `realloc` in
  place and moved, reused memory, and a session with no `unset`. The labels in trees and lists.
- Playwright: a real 0 in a tree and in a list, from `??` to `0`. Three things the browser
  tests didn't cover yet: jumping on the debugger's slider, zooming and panning the canvas, and
  names for pointers hidden in a typedef (`List l`, `Tree t`).
- The every-step comparison with GDB, unchanged. No program in it stores a 0 in a node or
  reuses freed memory.

### 13. Recordings of what the debugger draws (step 5a)

Every visualiser page has a recording of its drawing at each step
(`e2e/fixtures/visualiser-steps/`), which the browser tests replay and compare. The debugger
gets the same, for trees and lists, before its lists change in step 5f.

Today's browser tests compare its node values with GDB at every step, but its edges and names
only at chosen lines of a few programs. The arrows between list nodes aren't checked at all.

**What's recorded.** `e2e/fixtures/debugger-steps/<program>.json` has one entry for each step of
a program in `e2e/programs/`:

- The line highlighted.
- **What's drawn:** each tree and list node's label, each arrow by the nodes at its two ends,
  each name with the node it's on, and any arrow with no arrowhead. Two nodes with the same
  label stay apart.
- **Where it's drawn:** each node's place, in the canvas's own units and not in screen pixels, so
  the size of the window doesn't matter.

The two are kept apart, so when step 5f changes how lists look, only the places of lists can
change. What's drawn has to stay as recorded.

**Programs.** Every program in `e2e/programs/` that draws something and ends by itself, and new
ones for what those don't reach:

| | New programs cover |
|---|---|
| Lists | Inserting and deleting in the middle, a search, two lists, two nodes with one `next`, a circular list, freeing a whole list |
| Trees | Deleting a node with no, one and two children, joining two trees, a walk with an early exit, freeing a whole tree, a node with a link to its parent |
| Both | A list made from a tree, a program that crashes on NULL part way, one that reads input |

**What a replay checks.** `debugger-drawings.spec.ts` runs in the normal suite. For each program:

- Every step forward matches the recording, and so does every step back.
- Playing by itself ends on the same drawing. **Play** stops 30 steps ahead of where it started, so
  the test presses it again until the program ends.
- Nothing is logged as a console error.

A separate test samples the drawing while a step plays, for a tree and for a list: a node on both
steps never fades or jumps, and a new one never shows before its step.

Colours, line widths and fonts aren't recorded, and neither is a list's `prev`, which the debugger
doesn't draw.

**Recording.** `pnpm run e2e:record-debugger` makes them, with a config of its own as the
visualiser's has. It records each program twice, and writes nothing for one whose takes differ.
Each new recording is checked by hand against the C before it's trusted. Where today's drawing is
wrong, the bug is fixed or listed as a known failure, and never recorded as right.

**Lists with no end.** The recordings found that a list with no NULL `next` isn't laid out at all:
the page logs an error and keeps the drawing from the step before. The layout
(`layOutLinkedLists`) now places every node of any list:

- **A pointer to something that isn't drawn**, such as a node that's been freed, ends the list as
  NULL does. Two lists that both point at the same freed node are two lists.
- **A circular list** is a row like any other, with an arrow from its last node back to its first.
  When most `next`s in the circle go up in address, or as many go up as down, the first node is
  the one with the lowest address. Otherwise it's the one with the highest. So a list built
  front to back or back to front keeps its places as its circle closes, and no place depends on
  where a variable points or on the order of the nodes in the heap. A circle of two built back to
  front is the exception, and swaps its nodes.
- **A row that leads into a circle** ends at the circle's last node, with the same rule for which
  that is, counting only the circle's own `next`s. A node that points into the circle goes one
  column to the left of the node it points at, as in any list. A node that points at itself is a
  row of one.

### 14. `linked_list.c`, and a session with a list (step 5b)

The linked list page's five operations in real C, in
`client/src/visualiser-src/linked-list-visualiser/c/linked_list.c`, run on one live list by
`openSession`. The page itself doesn't change until step 5d.

**The C keeps the page's own functions.** They take the list last, change it in place, and return
nothing, or whether the value was found. In `bst.c` the root comes first and the new root is
returned. Changing the functions to match would change the code students see, so the annotations
say how to call them instead:

```c
//@structs list(struct node, value: value, next: next)
struct node { int value; struct node *next; };
struct list { struct node *head; };

//@structs start(create_new_list)
struct list *create_new_list(void) { ... }

//@structs op(append, "Append", value: int, list: root)
void append(int value, struct list *list) { ... }
```

| New annotation | Meaning |
|---|---|
| `list(struct node, value: value, next: next)` | The struct (or a typedef of it) that is a list node, and its fields for each part. Same rules as `tree`: the parts can be in any order, both are needed, and it can appear once. A program can have a `tree` and a `list` |
| `start(create_new_list)` | The function that makes an empty structure and returns its root. It can appear once, and the source has to define it |
| An `op` argument of type `root`, such as `list: root` | Where the function takes the root. The user isn't asked for it. An `op` can have one. Without one, the root comes first, as today |

**In the `structs.visual` section:**

- `list` is `{ "struct", "value", "next" }`, or `null`. `list.struct` is the struct's own name, seen
  through typedefs.
- `start` is the function's name, or `null`.
- Each operation has `rootAt`: the root's place among the function's parameters, from 0. It is 0
  without a `root` argument. `arguments` still lists only what the user gives.
- `tree`, `root` and everything else stay as they are. A program with only today's annotations
  gets the same section as before, plus `"list": null`, `"start": null` and `"rootAt": 0`.

Errors name their line, as for the other annotations: a missing, repeated or unknown part of
`list`, a struct or field the program doesn't have, a second `list` or `start`, a `start` function
the source doesn't define, and a second `root` argument in one `op`. An argument of any other type
is still an error, which now says that `int` and `root` are supported.

For a `tree` too:

- The struct needs a name, as in `struct node { ... }`. A typedef of one without a name is an error.
- Clang leaves a typedef out of the debug data when no variable, parameter or field uses it, so the
  instrumenter can't find it. The error says to name the struct instead.
- Only spaces and tabs separate an annotation's words. Any other space character is an error that
  gives its code, such as `U+00A0`.

**In a session** (`openSession`):

- `compileSession` exports the `start` function too.
- With `start`, `openSession` calls it once, and the session's root is what it returns. The root
  then stays the same: what an operation returns isn't a new root. `search` returns 0 or 1, for
  example. The session doesn't pass that value on, and nothing needs it yet.
- Without `start`, nothing changes: the structure starts empty, and an operation that returns a
  value returns the new root.
- `openSession` fails, naming the function, if `start` isn't exported, takes any parameters,
  doesn't return anything, returns NULL or anything else that isn't the start of memory it allocated,
  or doesn't return at all (it crashes, reads input, calls `exit` or hits a limit). An operation is still checked for the number of parameters it takes.
- The memory `start` allocates is on the session's heap like any other, so `root()` is the key of
  the `struct list` in every step's `heap`, also when the list has no nodes. Its `head` is the
  first node.
- `snapshot()` and `restore()` cover the list as they do a tree. A snapshot of a new session is
  the empty list. A call that doesn't return still changes nothing.

**`linked_list.c`** has the operations in the page's menu order:

| Function | Label | Arguments |
|---|---|---|
| `prepend` | Prepend | `value` |
| `append` | Append | `value` |
| `insert` | Insert | `value`, `index` |
| `search` | Search | `value` |
| `delete` | Delete | `index` |

- Their code is the page's code today, line for line
  (`e2e/fixtures/visualiser-code/linked-lists.json`), with one difference: `append`'s last line,
  `curr->next = new_tail`, has no semicolon on the page, so it doesn't compile. The C adds it, and
  the page will show it from step 5d.
- `create_new_node` and `create_new_list` aren't shown.
- The code has no checks on `index`, and the C keeps it that way. The page's form does the
  checking (`indexError` in `client/src/visualiser/useOperation.ts`, and `validateOperationArgs`),
  so a student never gets this far, and that stays in step 5d. Called directly in a session:

  | Index | `insert` | `delete` |
  |---|---|---|
  | Below 0 | Puts the node after the first one, or makes it the only one in an empty list. The lowest `int` is undefined in C, as `index - 1` overflows | Deletes the first node, or crashes on an empty list |
  | Past the end | Puts the node at the end | Reads through NULL, so the call ends in `crashed` and the list doesn't change |

### 15. List steps, and playing them (step 5c)

The same two halves as the BST page has: `listSteps` turns an operation's run into the steps the
page shows, and `LinkedListStepAnimationProducer` plays them. The page doesn't use either until 5d.

#### From a run to steps

`listSteps(run, operation, list)` in `client/src/Services/compiler/listSteps.ts` is a pure function:

```ts
export type ListTone = 'plain' | 'lit' | 'red';

/** Where an arrow ends. It's curved when it passes over a node on the row. */
export type ListArrow = { to: string; curved: boolean };

export type DrawnListNode = {
  /** The node's address, as its key in a step's `heap`. */
  key: string;
  value: number;
  /** On the row, or below the gap before that place. */
  at: 'row' | 'below';
  /** Its place, from 0. */
  place: number;
  tone: ListTone;
  /** Its `next` arrow, or null when it has none. */
  next: ListArrow | null;
};

export type ListStep = {
  /** The line of the operation's `code` to highlight, from 1. */
  line: number;
  head: ListArrow | null;
  /** By place, one below the row before the one on it. */
  nodes: DrawnListNode[];
  /** The variables that point at a place on the row, in the order they first appear. */
  pointers: { name: string; place: number }[];
};
```

**What it reads:** stops as in section 6, but a list operation is one call that loops, so there are
no calls to tell apart, and a bare `return;` is a stop too. The root is the struct a `start` function
made, and its first field of type pointer to the list's struct is `head`, whatever its name, and also
when it's NULL. The **list before** and the **list after** are what it leads to in the first and last
step. A run that didn't return gives no steps.

- **Pointers to a node** can be written several ways, such as `struct node *`, `Node *` or a typedef
  of the pointer itself, and a heap field's `typeName` has the one the field was declared with. So
  `VisualList` has `pointers: string[]`, every name the program's debug data has for such a pointer,
  seen through typedefs and qualifiers. `readVisualSection` works it out from the module's
  `structs.debug`; the `structs.visual` section itself doesn't change.
- **The operation's arguments** come from the run: `OperationRun` has `arguments: number[]`, what the
  user gave, in order, as the C function got them (32-bit ints). The variables of the first step can't
  give them, since those of an inner block come before the parameters, as in
  `for (struct node *curr = ...; ...)`.
- **A line's text** has no comments, also when a `/* ... */` started on an earlier line or a `//` one
  goes on after a backslash at the end of its line, and nothing of what its strings say. This is `codeLines` in `runCalls.ts`, so trees' steps read it too.

What is drawn starts as the list before, all plain, with no pointers. Tones and pointers stay until
the last step. **A stop gives a step when its line does one of these to the drawing:**

1. **Creates a node** that is in the list after, or links in one that already existed, such as another
   list's first node. It is `lit`, at the place it has there: on the row if that's the last place,
   otherwise `below`. If nodes that are still drawn go past that place on the row, it comes after them. It has the value it has in the list after from the start,
   so a value set on a later line (`n->value = value;`) doesn't show the memory's old one first.
2. **Points a variable at a node** that was in the list before. A new node isn't one, even when it gets
   the memory of a node freed earlier. The variable's pointer is drawn at that node's place.
   - If another drawn pointer is already on that node (`prev = curr`), the node has been passed, and
     is `red`.
   - If the operation frees that node later, it is `lit`.
   - Pointing a variable at NULL changes nothing, so the pointer stays where it is.
3. **Compares a node's value.** The line's text has the list's value field after `->` or `.`, and the
   line read a drawn node. The node is `lit` if it holds the operation's first argument, and `red` if
   not. (`step.reads` names the struct that was read, not the field, hence the text.)
4. **Changes a link**, `head` included. The arrow follows it, and the nodes stay where they are. It is
   curved when both ends are on the row and the target isn't the next place. For `head`, the next
   place is 0.
5. **Frees a node.** The node goes, with its arrow. Pointers at its place stay.

A line that does several gives one step. A line that does none gives no step, and doesn't move the
latest step's line. Nor does one that only does them to nodes that aren't drawn, such as those of
another list that the root also points to. Comparing the same node again on another line does give a
step, though only the highlighted line changes. In a tree's steps it can, but here the page never moves it.

**The last step** draws the list after, on the row, all plain, with no pointers. Its line is the run's
last stop if that is a `return`, with or without a value, or else the latest step's line. If there is
neither, the run gives no steps.

**Limits for now**, as for trees: C that doesn't keep to these gets missing or wrong steps, not an
error. Values are numbers. The operation loops and doesn't recurse. The list has an end. A line frees
a node only once nothing in the list points at it. The list gains at most one node, and a node that was
in the list before keeps its value. A node that leaves the list is freed. A variable's pointer
starts at the first node and moves on by one node at a time.

#### Special cases on the linked list page

There are none: the page plays `listSteps`' steps as they are. Until step 6b, it made two exceptions to
look exactly like the hand-written page:

| What the page showed | What it shows now |
|---|---|
| `delete` of index 0: the node being deleted stayed plain, though at any other index it turns blue | It turns blue (rule 2) |
| `search` of an empty list: nothing played | One step, the empty list on `return` |

The hand-written page's code for `append` had no semicolon after `curr->next = new_tail`. `linked_list.c` has it, and
the page shows it from 5d (section 14).

#### Playing the steps

```ts
export type DrawnList = { head: GraphicalLinkedListNode | null; headPointer: Path; length: number };

export default class LinkedListStepAnimationProducer extends LinkedListDeleteAnimationProducer {
  /** `list` is the list as drawn, such as a GraphicalLinkedList. It holds the new list once `play` returns. */
  constructor(list: DrawnList);
  /** Adds one run's steps to the timeline. Can be called again for another run of the same operation. */
  play(steps: ListStep[]): void;
}
```

It is in `linked-list-visualiser/animation-producer/`, and extends the delete producer because that
has every motion the operations use. It adds no shape, colour or duration. The caller shows the code
first, with `renderCode(operation.code)`. Drawn nodes and keys are matched by place, since values can
repeat. Each step is compared with the one before it, and all its changes play together:

| What changed | Existing method |
|---|---|
| A node is new | `addNodeAt` |
| A pointer appears / moves on by one | `initialisePointer` / `movePointerToNext` |
| A node turns blue / red | `highlightRightNode` / `highlightNotRightNode` |
| `head` appears / goes / points straight at a node / curves over | `initialiseHead` / `setHeadToNull` / `pointHeadToPrependedNode` / `pointHeadToNext`. If it appears pointing somewhere other than where it last pointed, the matching one of the last two plays with `initialiseHead` |
| An arrow appears, from a node on the row / below | `linkLastToNew` / `insertedNodePointToNext`. `linkLastToNew` takes the page's own arc as an option, for an arrow that appears curved |
| An arrow points straight at a node / curves over / goes | `pointToInsertedNode` / `morphNextPointerToArc` / `setNextToNull` |
| A node is gone | `deleteNode` |
| The last step, if a node was freed | `resetListAndColor`, as in `delete` today. It fades the first node twice, which puts its colour a little off a single fade's |
| The last step, if a node or an arrow isn't where it rests, or `head`'s arrow was pointed anywhere in the run (straight at a node it starts 1 px off where it rests) | `resetList`, which also fades the first node, and `resetColorNode` for the other coloured nodes |
| The last step otherwise | `resetPointers`, and `resetColorNode` for the coloured nodes. The list isn't laid out again |
| The line, if it isn't highlighted already | `highlightCode` |

`curr` and `prev` are the only pointers with a marker, so a variable with another name isn't drawn.

Laying the list out shows even when every node is already in place, because it centres every label again.
A label drawn before the web font loads sits 0.85 px off until something centres it. So `append`, `search`
and an `insert` at the end leave the nodes alone, as today's page does. (Found by comparing the two pages in
a browser in step 5d. jsdom's text never changes size, so the side-by-side tests changed it once the list was drawn.)

One difference is left. The hand-written `prepend`, and `insert` at 0, laid out the one node they added to an empty
list, and `append` didn't, though all three draw the same. The steps can't tell them apart, so none does now. It only
shows if the web font arrives while that first node is being added: its label then stays 0.85 px off until the list
is next laid out.

**Checked against the hand-written page**, as in section 7: `listSteps` with the page's special cases against every
step of the page's 27 recordings, then both producers side by side in jsdom at moments all through
each animation, for those recordings, for random lists (repeated values too), and for several
operations in a row on one list. Every circle, label, arrow and pointer, with its place, colour and
opacity, had to be the same, and so did the step count and times, the highlighted line, and the part
of the drawing each step works on (`focus`). Since step 6b, the recordings check the
steps and motions. `GraphicalLinkedList.test.ts` checks that the page ends each operation like one just opened on the
same values, and `GraphicalLinkedList.font.test.ts` the labels when the font loads late.

### 16. The linked list page on `linked_list.c` (step 5d)

`GraphicalLinkedList` runs `linked_list.c` for its five operations, and plays them with
`LinkedListStepAnimationProducer`, as section 8 did for BST. What a user sees doesn't change, apart
from the semicolon `append`'s last line gains.

**What needs the C and what doesn't.** Loading, New, Clear, sharing and switching theme only draw the
list, so they work as before. Structs CRUMBS runs its own operations, `runOperations`, on the same
class. They stay on the TypeScript in `linkedListRun.ts` while CRUMBS is on hold, and never open
the C.

**Opening the program.** `c/linkedListProgram.ts` opens `linked_list.c?session` once for the app, at
the first of the five operations:

```ts
export type LinkedListOperation = 'prepend' | 'append' | 'insert' | 'search' | 'delete';

export type LinkedListProgram = {
  /** The operation's C, as the code panel shows it. */
  code(operation: LinkedListOperation): string;
  /** Runs `operation` on a list that holds `values`, in order. */
  run(operation: LinkedListOperation, values: number[], ...args: number[]): ListStep[];
  /** Whether recording `operation` on that list reaches a limit, so `run` would throw. */
  isTooLong(operation: LinkedListOperation, values: number[], ...args: number[]): boolean;
};

/** Opens linked_list.c the first time it's called. Throws if the browser can't, and the next call tries again. */
export const openLinkedList: () => LinkedListProgram;
```

- `run` restores the empty list, prepends the drawn list's values from last to first with `apply`, and
  records the operation. So the C list can't differ from the drawn one, whatever drew it, and building
  it takes one short call for each value.
- `bstProgram.ts` does the same for BST, so what they share moves to
  `client/src/visualiser-src/common/pageProgram.ts`. `openBst` and `BstProgram` don't change.
- If the browser can't open the C, `validateOperation` returns "Couldn’t load the C code. Try again."
  and nothing else changes, as on the BST page. For `runOperations` it returns nothing and doesn't
  open the C.

**What the page checks first**, as today:

- The form refuses an index that isn't in the list, or past the end for `insert` (`indexError`), and
  anything that isn't a whole number (`validateOperationArgs`). Neither changes.
- `delete` called with an index that isn't in the list plays nothing, shows no code and leaves the
  list alone. The C would read through NULL.

**What goes.** The hand-written operations in `GraphicalLinkedList`, the append, prepend, insert and
search producers, `util/codeSnippets.ts`, and the methods only those used: `renderDeleteCode`,
`movePointerToNextAndHighlight`, `initialisePointerAndHighlight`, `resetPointersAndColor`, and
`LinkedListAnimationProducer`'s own `resetListAndColor`. CRUMBS still uses the rest.

**The page as it was, for the tests.** The hand-written list moved to
`client/src/test/handWrittenList/` unchanged, and only tests used it, as `handWrittenBst` was for BST.
Step 5c's side-by-side tests played it against the producer, and 5d's against the new
`GraphicalLinkedList`. Step 6b deleted it.

**Drawn elements and motions.** None are new: they are the ones in section 15.

**Very long lists.** Every step of a recording reads the whole list, so a walk to the end of a list
twice as long takes four times as long to record. Measured on 25 December 2026, on a laptop:

| Nodes | Deleting the last one, recorded | The same on the hand-written page, in all |
|---|---|---|
| 100 | 0.05 s | under 0.05 s |
| 400 | 0.7 s | 0.2 s |
| 700 | 2.2 s | 0.5 s |
| 800 | Reaches the 50 MB limit after 2.4 s, so it can't play | plays |

The limit is reached at about 730 nodes for that delete, 830 for an insert before the last node, 1,000 for a walk
that `append` or `search` makes to the end, and 6,000 for `prepend`. Only a link can hold that many values
without adding each by hand, and at 100 nodes the page already draws the list as a hairline.

**Decided on 25 December 2026:** an operation whose recording reaches a limit (size, statements or time) is refused.
The form says "This list is too long to play that. Try a shorter one." and nothing else changes: the list, the code
panel, the last run and an animation that's still playing all stay as they are. Another operation on the same list
that fits still plays. An animation that's playing waits while the page tries the recording, and carries on from
where it was: the controller pauses and plays the timeline again, so the time the page was blocked isn't counted.

- `GraphicalLinkedList.validateOperation(command, args)` returns that message. It's called before the controller
  touches the last animation. It records nothing for `runOperations`, or for a `delete` of an index that isn't in
  the list.
- `PageProgram` gains `isTooLong(operation, values, ...args): boolean`, which says whether recording the operation
  reaches a limit. For one that doesn't, `run` with the same arguments then gives the steps without recording it
  again. The program keeps a recording only from `isTooLong` until that `run` takes it, since the steps of a long
  list can take over 100 MB, and it never keeps a refusal, since the time limit depends on how busy the computer is.
- `run` still throws for an operation that doesn't return, whatever stopped it. `isTooLong` throws for a crash,
  since that's a fault in the C and not a long list.
- The BST page doesn't need it. Its values are 0 to 99 without repeats, so a tree has at most 100 nodes, and the
  slowest operation on 100 nodes in one long chain records in about 0.13 s.

The other pages with a limit have it in the structure itself. A heap holds 15 keys and a hash table 11, and inserting
into a full one plays its early return ("Table is full" in the hash table's C) and changes nothing. The list page's
limit is in the recording, not in `linked_list.c`, so there's no line of C to play, and the form says it instead.

### 17. Where the debugger's lists go (step 5e)

The debugger's lists move onto the linked list page's parts in two steps, as trees did. 5e works out
what's drawn and where, as `drawTrees` does. Nothing on the page changes until 5f, which draws it.

**Chosen from pictures on 25 December 2026:**

- Variable names go under the node with the list page's pointer marker, for any name.
- A circular list's arrow back goes over the top, on the list page's own curve.
- When two nodes point at the same node, the longest row stays straight and the others join it from
  below. Today the whole list moves when a node joins it, which happens on every insert in the middle.
- A `char` is written as in C, as in trees.
- **Arrows into one node are spread evenly around it**, and nothing is drawn over anything else.

```ts
type Spot = { x: number; y: number };

type DrawnLists = {
  nodes: { key: string; label: string; x: number; y: number }[];
  /** `curve` is a cubic: its start, two control points, and the middle of its arrowhead. */
  arrows: { from: string; to: string; curve: [Spot, Spot, Spot, Spot] }[];
  /** The variables pointing at a node, in the order the step's `variables` has them. Only nodes with one. */
  names: { key: string; names: string[] }[];
};

/**
 * Every list at a step, in the shared list parts' units, or undefined when no struct is a list.
 * `previous` is what this returned for the step before, of which it reads only the nodes' places.
 */
drawLists(programState: ProgramState, annotation: UserAnnotation, previous?: PlacesBefore): DrawnLists | undefined;
```

It's in `Component/Visualizer/Lists/drawLists.ts`, and pure. It draws every struct on the heap that's
annotated as a list, whatever the pointers do, and never throws. Labels and names follow the rules
in [section 11](#11-trees-in-the-debugger-step-4c), which move to a module trees and lists
share. A list's value is a `char` when its type is written `char`. A value that's a struct is written `{…}`, in
trees too, where it was `[object Ob…`.

**Rows.** An arrow goes from each node to the node its `next` points at, if that's drawn. As in trees and
in today's lists, a `next` that hasn't been set is followed too, so reused memory can still draw an
arrow. Nodes joined by arrows, in either direction, are one list.

- Each node goes one column to the left of the node it points at. The leftmost column of a list is
  the first.
- **The straight row** is the longest chain of nodes that ends the list. In a circular list the
  circle's own nodes are in it, with the longest chain that leads into the first of them before them.
- **Every other node that points into a row** starts a row below it, with the longest chain that leads
  into that node. The same goes for nodes pointing into those rows. A row comes right after the row it
  joins and any that join that row further left, each with everything that joins it. Rows that join
  at the same node go longest first.
- **When chains are as long as each other, they stay where they are.** They end at the same node, so the one that goes
  first is the one that was on that node's row at the step before, or the one that was further left there if both
  were. The rest stay in the order they were in down the page, going by the node that points at the shared one. If neither
  chain was drawn, as at the first step, the one with the lowest address in it goes first. So inserting or deleting
  the second node keeps the list on its row, and the new or removed node goes below, whichever variables the
  program has. Only a longer chain can take the row, as when several deleted nodes that still point at
  each other aren't freed.
- **A circle's row** starts with whichever of its nodes was first at the step before, by row and then from the left, so a
  list stays where it is as it closes and as nodes are inserted. A deleted node that still points into the circle leads into its
  row, so the row moves a column right until the node is freed. A circle that grows at its
  end from one node keeps that node first. If none was drawn, it's as today ([section 13](#13-recordings-of-what-the-debugger-draws-step-5a)).
- **Lists go down the page in the order they were in** at the step before. A list was on the row most of its
  nodes were on, or the higher one if two rows had as many, and lists from the same row go from the left. New ones go
  last, by the lowest address in each. So a list stays on top when a node is made in a freed place and when its last
  node is cut off, and when one node moves to another list, only that
  node changes rows.

**Places**, in the list page's units, which are half the debugger's:

| | |
|---|---|
| A column | 102 across, `nodePathWidth`. The first is at x = 100, over a tree's first column |
| The first row | y = 25, where it is today |
| Under a row | 98 below its nodes' centres, which fits two names. 20 more for each name after the second on one node |
| From there to the next row | 21, then 26 for the top half of its nodes |
| Above a list's straight row | At least 63 in place of that 26: room for an arrow back. An arrow whose control point is `H` above its row takes `63 + (H − 105) / 2`, and moves the first list down by what that is over 63 |

So rows of one list are 145 apart, and lists 182, unless a node has three names. A list keeps its
places when its last node points back along its straight row, up to 9 nodes in the circle.

**Arrows.** A node is a circle of radius 26 and an arrow ends 33.5 from the centre, the middle of an arrowhead whose
tip touches the circle, as on the list page. Angles are measured at the node an arrow points at, from its centre: 180°
is to the left and 90° is straight down.

- **Along a row:** straight, arriving at 180°.
- **From a row below:** `k` of them arrive evenly spread between the straight one and 115°, which leaves
  the marker under the node clear: each is `min(45, 65 / k)` degrees from the one before. The nearest row's
  arrow is the first after the straight one. An arrow leaves its node to the right, goes up between
  the two columns, and arrives pointing at the node's centre. With the node it leaves at (0, h) and the one it points
  at at (102, 0), for the `i`th of `k` from 1 at angle `a`:
  - `lane = 40 + 34 i / (k + 1)`
  - start (26, h), then control points (lane + 14, h) and `(102 − lane) / −cos a` from the target's centre at
    angle `a`, which is right above the lane
- **Back to the start of a circle:** the list page's curve (`Style.CURVED`) the other way round. It leaves its node up and to
  the left at 45°, and arrives up and to the right of the other at 45°. Its control point is halfway between
  the two nodes' centres and `max(105, 22 + 10 n)` above the row, where `n` is how many columns apart they are, so a
  long one clears the nodes it passes over. A node that points at itself has the same curve with `n = 0`, from its left
  to its right.

A curve with one control point is written as the cubic that draws the same line, and a straight arrow has its
control points at a third and two thirds. So every arrow has the same form, and 5f can move any into any other.

**What this keeps apart.** For up to three arrows from below, arrowheads don't touch. From four on they're
as evenly spread, and closer than an arrowhead is wide. No arrow crosses another.

An arrow from below also has names to pass, which 5f has to place:

- **Under the nodes in the rows between,** it passes to the right of their centres. The taller the arrow, the closer: for
  single nodes joining at one node, 57 with two of them, 46 with six, 43 with ten and 35 with forty. So a name up to 90
  wide is clear of it with six, and a wider name or a taller arrow needs a check.
- **Under the node it points at,** it passes to the left of the centre. From 55 below, about where the names start, that's
  at least 18 for up to six arrows, 17 for ten and 15 for forty. So 5f moves those names right until they're clear, as
  it does for a tree node under its parent's edge.

**Tests.** Vitest: `drawLists` on real C, compiled and recorded, for inserting and deleting at each place, two and more
rows joining at one node and at different ones, a row joining a row that joins, circles of 1 to 30 nodes
with and without rows leading in, freed nodes, two kinds of list, chars, unset values and hidden names. For every step
of every program in `e2e/programs/` with a list, and for random graphs: no two nodes overlap, no arrow crosses another or passes through a
node, and arrows into a node are evenly spread. The same nodes, arrows and names are drawn as in the 5a recordings.

### 18. The debugger's lists on the list page's parts (step 5f)

`/debugger` draws a program's linked lists from `drawLists` ([section 17](#17-where-the-debuggers-lists-go-step-5e)),
with the linked list page's own nodes, arrows, pointer marker and motions in SVG.js, in place of the
Framer Motion list components. Trees and lists now share one canvas, one theme (`canvasThemes`), one
scale (2), and one motion speed (400 ms).

**Changes to shared parts** (agreed on 25 December 2026; the linked list page looks and moves the same):

- **`client/src/visualiser-src/linked-list-visualiser/util/util.ts`**:
  - `listNodeFontSize(value: number | string)` accepts strings too (`'??'`, `'a'`, `'{…}'`), matching `treeNodeFontSize`.
  - `type CubicCurve = readonly [Point, Point, Point, Point]` with structural `type Point = { readonly x: number; readonly y: number }`
    (so `visualiser-src/` never imports from `visualiser-debugger/`).
  - `cubicPath(curve: CubicCurve): string` formats a four-point cubic as `M x0,y0 C x1,y1 x2,y2 x3,y3`.
- **`client/src/visualiser-src/linked-list-visualiser/data-structure/GraphicalLinkedListNode.ts`**:
  - Export `ListNodeDrawing = { boxTarget: Circle; numberTarget: Text; pointerTarget: Path; arrowTarget: Marker; x: number; y: number }`.
  - Add `GraphicalLinkedListNode.drawing(label: number | string): ListNodeDrawing`: creates the hidden circle
    (`shapeAttributes`), text (`textAttributes` + `listNodeFontSize(label)`), path (`pathAttributes`) and its
    own `<marker>` (`arrowTarget`, kept so removing a node removes its marker from `<defs>`; note SVG.js
    places markers in the root `<svg>`'s first `<defs>`, which is `TreeLayer`'s, so tests look markers up by id).
  - `from(input)` delegates to `drawing(input)` and keeps plotting `getPointerPath(0, topOffset, nodePathWidth, topOffset)`
    (`Q`, 8 entries) so the linked-list page's `Q`-to-`Q` morphs stay identical.
- **`client/src/visualiser-src/linked-list-visualiser/data-structure/pointerMarkers.ts`**:
  - Extract a shared arrow-path helper (`addPointerArrow(group, variant)`) and font/fill styling helper.
  - Export standalone `createPointerArrow(): G` (a hidden `<g>` with the list page's
    `M18 27L25 1L32 27L25 23L18 27Z` triangle styled with `canvasTheme.currFill` and
    `canvasTheme.currStroke` on the current canvas target, marked `data-pointer-marker="true"`)
    and `createPointerLabel(name: string): Text` (a standalone hidden `<text>` on the current canvas target in
    `canvasTheme.fontFamily`, size 18, weight 600, `anchor: 'middle'`, `fill: canvasTheme.pointerLabelColor`).
  - `drawPointerMarkers()` keeps building `#current` and `#prev` with non-hidden child labels and the
    `!canvasTheme.textPointerLabels` glyph fallback so the list page is completely unchanged.
- **`client/src/visualiser-src/linked-list-visualiser/animation-producer/LinkedListAnimationProducer.ts`**:
  - Add minimal shared motion primitives using SVG.js's existing default 400 ms duration (no new duration
    constants): `createNodeAtSpot(node, spot)`, `moveNodeTo(node, spot)`, `freeNodeDrawing(node)`,
    `showArrow(path, curve)`, `moveArrow(path, curve)`, and `hideArrow(path)`.
  - **`showArrow(path, curve)` plots synchronously with `path.plot(cubicPath(curve))` before animating
    `opacity: 1`** (never `animate(1).plot(...)`), guaranteeing that every `moveArrow` morphs a 10-element
    `M ... C ...` `PathArray` into a 10-element `M ... C ...` `PathArray` (SVG.js 3.2.5 `Morphable.morph`
    truncates if path command lengths differ).

**How `ListLayer` and `GraphicalLists` draw it.** Mirrors `TreeLayer` and `GraphicalForest`
([section 11](#11-trees-in-the-debugger-step-4c)):

- `Component/Visualizer/Lists/ListLayer.tsx` renders `<g id={TARGET.canvas.slice(1)} transform="scale(2)"><defs /></g>`
  — i.e., `id="debugger-lists-canvas"` from `namedCanvasTarget('debugger-lists')` (matching
  `TreeLayer`'s `id="debugger-trees-canvas"`). `LIST_SCALE = 2` matches `TREE_SCALE = 2`. Changing the
  debugger's light or dark mode updates `canvasTheme` and redraws both layers at once with no motion.
  Cleanup runs `lists.finish()` in `useLayoutEffect(() => () => lists.finish(), [lists])` (mirroring
  `TreeLayer.tsx`) so `getBBox()` never runs on detached SVG nodes.
- `Component/Visualizer/Lists/ListAnimationProducer.ts` extends `LinkedListAnimationProducer` with
  `showMarker`, `moveMarker` (both positioning the marker group via its `transform` so its CTM carries its
  place), `hideMarker`, `showName`, `moveName`, and `hideName` (matching `ForestAnimationProducer`, 400 ms).
- `Component/Visualizer/Lists/GraphicalLists.ts`:
  ```ts
  class GraphicalLists {
    /** Plays from what's drawn to `lists`. Undefined is the same as no lists. */
    show(lists: DrawnLists | undefined): void;
    /** Ends any motion that's running, with everything where it was going. */
    finish(): void;
    /** Draws the last step shown from nothing, with no motion, in the current theme. */
    redraw(): void;
  }
  ```
  `show` finishes any running motion, compares what's drawn with `lists` by node key (`addr`) and variable
  name, and plays the difference as one phase on a `VisualiserController` at 1×:

  | What changed | Motion | Existing / shared method |
  |---|---|---|
  | A node is new | Placed at its spot and fades in | `createNodeAtSpot` |
  | A node is gone | Circle, label and outgoing arrow fade out; all four shapes (including `arrowTarget`) are removed by the next `show` or `finish` | `freeNodeDrawing` |
  | A node moved | Circle and label move together | `moveNodeTo` |
  | A node's label changed | Label text and `listNodeFontSize` update at once, re-centred | none |
  | An arrow is new | Hidden path is plotted synchronously at `[p0 + Δfrom, p1 + Δfrom, p2 + Δto, p3 + Δto]` (where `Δ = spotBefore - spotNow`, or `{ x: 0, y: 0 }` for a new endpoint), fades in, and if either endpoint moved animates to `after.curve` | `showArrow`, `moveArrow` |
  | An arrow is gone | Fades out | `hideArrow` |
  | An arrow's curve changed (different target, moved endpoint, or straight ↔ joining ↔ circle) | Morphs smoothly from the old cubic to the new cubic | `moveArrow` |
  | A variable moves to another node | A marker slides with it from the node it was on, solid all the way: one for each node that variables came from. A node keeps its own marker while any variable points at it, so the marker that slides away from it, or onto it, is a second one. Extra markers on a node are removed by the next `show` or `finish` | `moveMarker` |
  | A node with no marker gains only variables that weren't drawn before | One marker triangle (`createPointerArrow()`) placed under `(node.x, node.y + 26)` fades in | `showMarker` |
  | A pointed-at node moved | Its marker triangle moves with it, at the node's own ease-out pace | `moveMarker` |
  | A node loses its last pointing variable, and none of the ones it had is drawn any more | Its marker triangle fades out and is removed by the next `show` or `finish` | `hideMarker` |
  | A variable name is new / moved / gone | Matched by variable name; fades in, moves to its new spot, or fades out (400 ms) | `showName`, `moveName`, `hideName` |
  | Nothing changed | Nothing plays | |

**Pointer names (`Component/Visualizer/Lists/listNameSpots.ts`).** Pure function
`listNameSpots(lists: DrawnLists, widthOf: (name: string) => number): Map<string, NameSpot>`:

- Each pointed-at node has one marker triangle directly under it, placed by translating the group by
  `(node.x - 25, node.y + 26)` (so its tip `(25, 1)` sits at `(node.x, node.y + 27)` and its bottom at
  `node.y + 53`).
- Its variable names stack below the marker in the order `lists.names` has them, with no commas:
  first baseline at `node.y + 74` and `20` between baselines,
  fitting two names inside `drawLists`'s `ROOM_FOR_TWO_NAMES = 98` and adding 20 per name after that.
- **Clearance from arrows from below (section 17):** sample each arrow from below (its `from` node
  is on a lower row than its `to` node) along `t ∈ [0, 1]` inside the stack's vertical text band
  `[topBaseline - 14, bottomBaseline + 4]`, using clearance `7` (`6` gap + `1` half-stroke, since `strokeWidth = 2`).
  - Samples to the left of `node.x` that intersect `[x - widest / 2 - 7, node.x]` (arrows arriving at `node`
    from below) set a left fence `maxX + 7`. If the stack reaches past it, the whole stack shifts **right**
    until its left edge clears `leftFence`.
  - After any rightward shift, samples to the right of `node.x` that intersect the stack's shifted horizontal
    span (`sample.x > node.x && sample.x <= x + widest / 2 + 7`, i.e., tall arrows passing on the right side
    of `node`) set a right fence `minX - 7`. If the stack reaches past it, the stack shifts **left** without
    crossing any `leftFence` (and if `rightFence - leftFence < widest`, it cannot fit between fences at this
    `y` and drops down below).
- **Clearance from neighbouring names and lower-row shapes:** nodes are placed in `lists.names` order.
  While any name in the stack overlaps an already-placed name (`|a.y - b.y| < 20` and
  `|a.x - b.x| < (a.width + b.width) / 2 + 6`), cannot fit between a left and right arrow fence at its
  current `y`, or overlaps any other node's circle (`[ny - 26, ny + 26] × [nx - 26, nx + 26]`), horizontal
  straight arrow, a circle's arrow back (sampled as above, `7` clear on every side), or pointer marker
  (`[nx - 7, nx + 7] × [ny + 26, ny + 53]`), the whole stack moves **down** `20` at a time (re-checking
  fences at each new `y`) until clear.
  *(Known limit: in an extreme multi-row layout where a stack drops past a lower row's node circle, it lands
  below that lower row.)*

**Sparse place history and chunked recomputation.** Each step's list layout depends on the step before it
starting from step 0, so jumping on the slider or stepping back always draws the exact same layout as
stepping forward from step 0, without storing whole drawings for up to 100,000 steps:

- **`Component/Visualizer/Lists/listPlacesHistory.ts`** (pure data structure):
  - Keeps only per-step diffs (`Map<string, Spot | null> | null`: added/moved keys map to their new `Spot`,
    removed keys map to `null`, unchanged steps store `null`) plus full `PlacesBefore` checkpoints every
    256 steps.
  - `placesBefore(0)` returns `undefined`.
  - `append(state, annotation)` computes `drawLists(state, annotation, lastPlaces)`, records only changed
    keys (and for an empty-list step with `nodes: []`, records `null` removals for every key in `lastPlaces`
    so later steps never inherit stale spots), updates `lastPlaces`, and returns the `DrawnLists` for that step.
  - `placesBefore(index)` reconstructs `PlacesBefore` for step `index` (`index > 0`) by starting from the
    nearest checkpoint `<= index - 1` and applying at most 255 deltas (< 0.1 ms random access).
  - The store draws the displayed step only, with
    `ProgramParser.parseState(states[index].programState, annotation, history.placesBefore(index))`.
- **`Component/Visualizer/Lists/listHistoryMachine.ts`** (explicit discriminated-union state machine,
  pure `transition(state, event)` with `satisfies never`, `Object.freeze`-safe):
  ```ts
  type RecomputeState =
    | { status: 'idle'; annotation: UserAnnotation; builtCount: number; requestId: number }
    | {
        status: 'recomputing';
        annotation: UserAnnotation;
        nextIndex: number;
        total: number;
        requestId: number;
      };
  ```
  Transition rules:
  - `reset`: always increments `requestId` (`state.requestId + 1`, never resets to 0) and transitions to
    `{ status: 'idle', annotation: state.annotation, builtCount: 0, requestId: state.requestId + 1 }`.
  - `annotationChanged(annotation, total)`: always increments `requestId`. When `total === 0` or
    `annotation` has no `LinkedList` struct, transitions straight to
    `{ status: 'idle', annotation, builtCount: total, requestId }`. Otherwise transitions to
    `{ status: 'recomputing', annotation, nextIndex: 0, total, requestId }`.
  - `stepAppended(total)`: when `idle`, updates `builtCount` to `total` (and the store calls
    `history.append` synchronously when `annotation` has lists). When `recomputing`, updates `total`
    without calling `history.append` (the chunk loop catches up).
  - `chunkProcessed({ requestId, nextIndex })`: ignored when `status !== 'recomputing'` or
    `event.requestId !== state.requestId`. When `nextIndex >= state.total`, transitions to
    `{ status: 'idle', annotation: state.annotation, builtCount: state.total, requestId: state.requestId }`;
    otherwise updates `nextIndex`.
- **Store and selector contract (`frontendStateStore.ts`, `globalStateStore.tsx`, `useDebugger.ts`, `Controls.tsx`, `VisualizerMain.tsx`):**
  - `frontendStateStore` keeps `states: { programState: ProgramState }[]` (preserving `states.length` and
    `states[i].programState` for `Controls.tsx` and `Controls.test.tsx`), `currentIndex`, `isActive`, and a
    **cached, referentially stable** `currentFrontendState: FrontendState | undefined` (so
    `useFrontendStateStore((s) => s.getCurrentStep().frontendState)` never allocates a new object per
    render and never triggers React 18 `useSyncExternalStore` loops).
  - `currentFrontendState` is recomputed when `currentIndex` changes, a step is pushed at `currentIndex`,
    `setAnnotation` runs, or a recompute chunk advances `nextIndex` past `currentIndex`.
  - When `setAnnotation(annotation)` triggers `recomputing`, `history.clear()` runs first and the first chunk
    (up to 256 steps / 8 ms) runs synchronously so ordinary programs finish immediately in one turn; remaining
    chunks schedule via `requestAnimationFrame` (or `setTimeout(..., 0)` fallback) and check `requestId`
    before applying. While `status === 'recomputing'` and `currentIndex > nextIndex`, `currentFrontendState`
    updates `trees` immediately and draws provisional `drawLists(states[currentIndex].programState, annotation, undefined)`
    so the step's nodes, arrows, and names always match the displayed step and new annotation (never an earlier
    step or old role), then updates to history-aligned places as soon as a chunk reaches `nextIndex > currentIndex`.
    A layer that then looks the same stays the same object, so motion it's playing isn't cut short.
    `resetTimeline()` also clears `history`. On step 0 (`states.length === 0`), `pushStep(state, userAnnotation)`
    syncs the machine's annotation through `transition(..., { type: 'annotationChanged', annotation, total: 0 })`.
  - `globalStateStore` forwards annotation changes (`updateUserAnnotation`, `updateStackAnnotation`,
    `updateTypeAnnotation`, `removeTypeAnnotation`, `addTypeDeclaration`, `clearUserAnnotation`) directly
    to `useFrontendStateStore.getState().setAnnotation(userAnnotation)`, so `VisualizerMain.test.tsx` and
    `Configuration.*.test.tsx` stay wired even when `Controls` isn't mounted.
  - Remove the redundant `useEffect` in `Controls.tsx:114-131` (which previously re-parsed only
    `latestProgramState` and double-pushed steps); `useDebugger.ts` calls
    `useFrontendStateStore.getState().pushStep(state, userAnnotation)`.

**Canvas, `viewCentre`, and removed legacy code.**

- `FrontendState` (`Types/frontendType.ts`) simplifies to `{ trees?: DrawnTrees; lists?: DrawnLists }`
  (`INITIAL_GRAPH = {}`).
- `viewCentre` centres on the bounding box of all drawn nodes across both `trees` and `lists`, scaled by 2
  (or `{ x: 0, y: 0 }` when empty). Since `dev`'s #319 the locked view also zooms out, never below 25%, to
  show the whole drawing with its names and arrows. `drawnArea.ts` measures it in place of `viewCentre`,
  and `homeView.ts` picks the view.
- `ProgramParser.parseState(programState, annotation, previousLists?)` returns `{ trees, lists }` using
  `drawTrees` and `drawLists`.
- `LinkedList` (`Component/Visualizer/Visulizer/linkedListVisualizer.tsx`) renders only `SvgComponent`
  with `<TreeLayer trees={graphState?.trees} />` and `<ListLayer lists={graphState?.lists} />`.
- **Deleted:** `Component/Visualizer/Entities/` (all `BaseEntity/`, `CoreEntity/`, `DrawableEntities/`),
  `Component/Visualizer/Util/hoverDebugger.tsx`, `Component/Visualizer/Parser/linkedListParser.ts`,
  `linkedListHeap.ts`, `linkedListLayout.ts`, `linkedListEntities.ts`, `Component/Visualizer/Parser/util/`
  (`unionFind.ts`, `rootedTree.ts`, `graph.ts`), unused legacy constants (`NODE_SIZE`, `EDGE_WIDTH`,
  `NODE_MIN_DISTANCE`) in `globalStateStore.tsx`, and unit tests that only tested the deleted Framer Motion
  entity/layout internals. Behavioural tests (`linkedListParser.labels.test.ts`, `treesBesideLists.test.ts`,
  `Configuration.*.test.tsx`, `VisualizerMain.test.tsx`) are updated to test through `ProgramParser` /
  `DrawnLists` / `ListLayer`.

**E2E support and 5a recordings.**

- **`e2e/support/canvas-reader.ts` and `e2e/support/drawing.ts`**:
  - Identify `treeLayer` strictly by `#debugger-trees-canvas` and `listLayer` strictly by
    `#debugger-lists-canvas` (updating `IN_TREE_LAYER` in `drawing.ts` too, since both layers are direct
    `<g transform="scale(2)"><defs /></g>` children of `<svg>`).
  - In `listLayer`:
    - `list.nodes`: `<circle>`s + centred `<text>` labels (same logic as `treeLayer`).
    - `list.lines`: `<path class="path">` cubic arrows (parsing numeric coordinates across either comma- or
      space-separated SVG.js `PathArray` formatting), extracting start `(x0, y0)`, end `(x3, y3)`, opacity,
      and `marker-end` arrowhead.
    - `list.markers`: `<g data-pointer-marker="true">` triangles, recording tip `(x, y)` in canvas units
      (transforming `(25, 1)` through the group's CTM) and opacity.
    - `list.names`: every non-node `<text>` in `listLayer` with baseline centre `(x, y)`, `width`, and
      `opacity` (same shape as `tree.names`).
- **`e2e/support/debugger-picture.ts` and `e2e/support/drawing.ts` (`listNameOwner`, `pointerFaults`, `fadingIn`, `Drawing.namesOf`)**:
  - Group visible list names into stacks (same `x` within 2 canvas units, baselines `40` canvas units apart,
    i.e., `20` list units × scale 2) — parallel to `treeNameOwner`.
  - Match each stack to the owning list node whose `y` satisfies `topBaseline >= node.y + 148 - 2` with
    `(topBaseline - (node.y + 148)) / 40` a non-negative integer and `|stack.x - node.x| <= widest / 2 + 16`
    canvas units (a left fence from an arrow left of `node.x` is at most `node.x + 7` list units = `+14`
    canvas units, and a right fence shifts by `< widest / 2`). Disambiguate remaining candidates by preferring
    an exact centre match (`<= 2`), then a node with a visible pointer marker (`|marker.x - node.x| <= 2`
    and `|marker.y - (node.y + 54)| <= 4`), then smallest `|stack.x - node.x|`.
  - `pointerFaults` validates that every list node owning at least one visible name has a visible pointer
    marker (`opacity >= 0.5`) under its circle at `(node.x, node.y + 54)` (within 4 canvas units), and flags
    any name whose owning node lacks one.
  - `fadingIn` includes `list.markers` alongside nodes, lines, and names.
  - In `e2e/support/drawing.ts`, compute `pxPerUnit` from any visible circle (tree or list) and scale
    `Drawing.namesOf` offsets by `pxPerUnit` (or delegate `settledPointerLabels` to `readCanvas` +
    `pictureOf` in canvas units while keeping screen-pixel reads for zoom/pan checks).
- **`e2e/support/debugger-frames.ts`**: `MOTION.list` matches `MOTION.tree` (`{ pace: 0.004, least: 350 }`),
  reflecting SVG.js's 400 ms transitions.
- Re-record `e2e/fixtures/debugger-steps/` (`pnpm run e2e:record-debugger`) and verify by diff against the
  previous recordings that **only** list node places, `char` labels in lists, and position-based renumbering
  of duplicate labels (`two_lists.json` step 20, hand-checked) changed (every node count, arrow topology,
  pointer name ownership, highlighted line, and tree place stays identical).

**Checked by:**

- Vitest: shared part extensions (`GraphicalLinkedListNode.drawing`, `listNodeFontSize`, `cubicPath`,
  `pointerMarkers`, linked-list page parity tests untouched); `listNameSpots` (centred, stacked, shifted
  right clear of joining arrows, shifted left clear of tall passing arrows, dropped down clear of wide
  neighbours and lower-row circles/arrows/markers); `listPlacesHistory` (delta storage, `placesBefore(0)`,
  empty-list removals, checkpoint random access matching sequential replay across 1,000+ steps);
  `listHistoryMachine` (pure `transition`, `Object.freeze` immutability, stale `requestId` rejection,
  chunked recomputation on role/annotation change, `total === 0` no-op, and `reset` incrementing
  `requestId`); `GraphicalLists`, `ListLayer` (including `useLayoutEffect` cleanup), and `VisualizerMain`
  in jsdom with `stubSvgLayout({ groups: true })` (forward, back, jump, theme redraw, marker/arrow/name
  lifecycle, cubic morphing, equality with fresh draw, both layers together, light & dark themes, viewBox
  centring, referentially stable store selectors).
- Playwright: full debugger e2e suite (`debugger-drawings.spec.ts`, `debugger-trees.spec.ts`,
  `debugger-views.spec.ts`, `debugger-real-zero.spec.ts`, `linked-list.spec.ts`, `every-step.spec.ts`,
  `examples.spec.ts`, `types-and-variables.spec.ts`), plus frame-motion checks on list steps.
- Visual comparison: side-by-side screenshots and video of the new SVG.js debugger lists vs the previous
  Framer Motion version (and beside trees in `tree_and_list.c`, in light and dark modes).

### 19. Recordings of the pages' motion (step 6a)

`client/src/test/handWrittenBst/` and `handWrittenList/` were the two pages as they were before they ran C.
Only tests used them, as the reference for "exactly like today's page". Deleting them in step 6b leaves the browser
tests as that reference, so the browser tests had to notice what the side-by-side tests did.

**They didn't.** Measured on 26 December 2026 by breaking the pages on purpose and running the 293 browser tests
that touch them. The recordings of section 13's kind for these pages (`e2e/fixtures/visualiser-steps/`) read each
step once it has settled, so a fault that only shows on the way there passes them:

| Fault | Browser tests before | Side-by-side tests |
|---|---|---|
| All of a tree step's motions play at once instead of in turn | Not noticed | Noticed |
| A tree step that changes nothing takes no time | Not noticed | Noticed |
| The stage zooms out for a new node when it appears, not before | Not noticed | Noticed |
| The list forgets how long it is after an operation, so deleting a value just added does nothing | Not noticed | Noticed |
| A tree's nodes move slower than its edges (shared code) | Only by CRUMBS' step counts | Noticed |

The new test notices all five, and four more that weren't run against the browser tests before: an edge that slides in
instead of appearing in place, a tree that closes up a phase late, a list's node that fades once where it faded
twice, and a list pointer that moves slower.

**What is recorded.** `visualiser-motion.spec.ts` opens a case, presses Run at the slowest speed, and takes over with the progress slider
during the first step. It reads the page at about four places to a step, forwards and then back, and compares
each with `e2e/fixtures/visualiser-motion/<topic>/<case>.json`: the readout, the code line marked, every visible
shape's place, outline, colours, dashed border and opacity, and the stage's pan and zoom. It compares the narration at the end of
each operation too, and what an operation that plays nothing leaves on the page.

- **Cases:** the pages' 90 runs in `visualiser-cases.ts`, 8 sessions of 3 to 9 operations on one page, each in both
  themes, since an operation starts from whatever the last one left behind, and 6 runs on a phone, where the stage is zoomed
  to fit what is drawn. A tree zooms out before a new node appears, and a list after.
  The AVL, sorting, heap and hash table pages joined later, in steps 7b, 8c, 9a and 10a.
- **Tolerances:** labels and the stage may be 1 px off, since they are placed by measuring text. A label may be 2.5 px
  off in height: one drawn as the page opens may be measured before its font has loaded, and keeps that place until it
  moves. Everything else may be off by its rounding, and a colour by 3 in 255.
- **Not noticed:** a run that is slower by the same factor throughout, since the slider is a share of the run. A
  count the page keeps but doesn't show, such as a hash table's probes, which unit tests check. And
  anything only another program would show, such as pointing `head` away and back: `linked_list.c` never does, so
  `LinkedListStepAnimationProducer`'s own tests on `odd_lists.c` and `two_lists.c` cover those, and stay.

### 20. `avl.c`, and its steps (step 7a)

`client/src/visualiser-src/avl-tree-visualiser/c/` gets the same three files as the BST:
`avl.c`, `avlSteps.ts` and `avlProgram.ts`. Nothing on the page uses them until step 7b,
so nothing a user sees changes.

**`avl.c`** has the page's five operations. `insert` and `delete` are the page's own code,
line for line, except where that wasn't C:

| The page's snippet | `avl.c` |
|---|---|
| `null` | `NULL` |
| `node->height = height(node);` | `update_height(node);` |
| `int balance = height(node->left) - height(node->right);` (insert) | `int balance = get_balance(node);`, as delete already had |

The traversals are `bst.c`'s. The snippets call helpers that the page never showed, and
those are now real: `create_new_node`, `height`, `update_height`, `get_balance`,
`rotate_left`, `rotate_right` and `find_min`. A node keeps its height in `int height`, 1 for
a leaf.

**`avlProgram.ts`** is `openAvl(): AvlProgram`, the AVL's `openBst`, with
`AvlOperation = 'insert' | 'delete' | 'inorder_traversal' | 'preorder_traversal' | 'postorder_traversal'`.
A page program first builds the drawn tree by inserting its values. For a BST, inserting
in preorder gives the same tree, but an AVL tree can rotate on the way: 40, 25, 15, 10, 5,
... builds a different tree from the one drawn. So `levelOrder(preorder: number[]): number[]`
gives the values a level at a time, left to right. No insert in that order rotates, because
an AVL tree cut off at any point in it is still balanced. Everything the page draws is
balanced: it rebuilds a link's values into a balanced tree if they aren't one.

#### The special case on the AVL page

`avlSteps(run, operation, tree)` calls `treeSteps`, then applies one special case on `delete`,
matching [the BST page](#the-special-case-on-the-bst-page):

| When | What the page shows | What C gives | Handled in |
|---|---|---|---|
| `delete` finds a node, the successor included | The step is on `} else {` | The line that picks the case: `struct node *temp = node->right;`, `struct node *temp = node->left;` or `} else if (node->right == NULL) {` | `findOnElse` in `avlSteps.ts` |

**Dropped in step 7c.** To match the hand-written page first (step 7b), `avlSteps` carried six more special cases, now removed:

| What the hand-written page showed | What it shows now |
|---|---|
| `insert` into a non-empty tree: the new node turned plain in a second step on `return create_new_node(value);` | Stays lit until a rotation moves it or the last step |
| `insert` walking back up past a balanced node: lit on `} else {` before `return node;` turned it plain | Only `return node;` turns it plain, matching `delete` |
| `delete` of a value not in the tree: one no-op step per ancestor on the last `return node;` | Ends once everything turns plain, matching duplicate `insert` and BST `delete` |
| `delete` where nothing moves at the end: a final no-op step | Ends on the last real step |
| `delete` of the root with one child: last step stayed on `free(node);` | Last step is on `return temp;` |
| `delete` of the only node: ended on `free(node);` | Last step is on `return temp;` with nothing drawn |

### 21. The AVL page on `avl.c` (step 7b)

`GraphicalAVL` runs `avl.c` for every operation, and plays its steps with `AVLStepAnimationProducer`.
What a user sees stays the same, apart from the three non-C lines in `insert` and `delete` that section 20
made into real C (`e2e/fixtures/visualiser-code/avl-trees.json` is updated for those three lines; line numbers
and highlighted steps are unchanged).

**Shared search-tree base.** `GraphicalSearchTree` (`binary-search-tree-visualiser/data-structure/GraphicalSearchTree.ts`)
holds the common `insert`, `insertAll`, `delete`, traversal, `data`, `validateOperation`, and `runAll` code for
both `GraphicalBST` and `GraphicalAVL`. `GraphicalAVL` overrides `open()` (`openAvl()`), `createProducer()`
(`AVLStepAnimationProducer`), `generate()`, and `load()` (rebalancing on load).

**Playing rotations, value swaps, and CRUMBS counts.** `BSTStepAnimationProducer` and `stepPhases.ts` gain three
general capabilities (no topic branches or new durations):

- **Rotations (`turnedEdges.ts`):** when a step moves nodes and reverses an edge between a parent and its child,
  `turningStages` inserts intermediate link-only stages (updating the old parent's link first, then the new
  parent's link, while nodes stay in place) before laying out the rotated tree and fitting stage bounds to it.
  Each reversed edge increments `rotations`.
- **Value swaps (`BSTAnimationProducer.updateNodeValue`):** when a node keeps its key across a step and its
  value changes (successor copy during two-child delete), its label fades out and back in over 400 ms with the
  new value and `treeNodeFontSize`.
- **Structs CRUMBS counts:** `justPassed` counts only nodes transitioning from `plain` to `outline` or `red`
  (the walk down, without double-counting nodes lit on the way back up). `AVLStepAnimationProducer` exposes
  `{ rotations, nodesPassed }` in `stepCounters`.

**What moves and what's recorded.** In step 7b, the hand-written AVL implementation moved to
`client/src/test/handWrittenAvl/` as the test reference, and 81 baseline motion recordings were added in
`e2e/fixtures/visualiser-motion/avl-trees/`. In **step 7c**, `client/src/test/handWrittenAvl/` and
`client/src/test/avlPage.ts` are deleted, special cases #2–#7 are dropped (keeping only `findOnElse`),
`stepPhases.ts` emits `{ kind: 'value' }` motions even on resting steps, and the affected AVL and CRUMBS
recordings and browser specs are updated.

### 22. `sorting.c` for Bubble, Insertion and Selection, and `//@structs array` (step 8a)

The sorting visualiser moves onto compiled C in four steps, the same visual-fidelity-first pattern
as BST, linked lists and AVL: iterative sorts first (`8a`), then Merge and Quick (`8b`), then the
sorting page itself with motion recordings and CRUMBS counts (`8c`), and finally choosing which
special cases to keep and deleting the hand-written algorithms (`8d`).

Step 8a adds `//@structs array(...)` and array session support, compiles `sorting.c` for Bubble,
Insertion and Selection, and checks `sortSteps` against all 41 Bubble, Insertion and Selection
recordings in `e2e/fixtures/visualiser-steps/sorting-algorithms/`. The page itself doesn't change
until step 8c.

#### `//@structs array(...)` and `op` parameters (`data`, `size`)

Sorting functions take `(int arr[], int arr_size)` rather than a wrapper struct pointer, while the
session still owns one live heap struct (built by `start` and grown by `append`):

```c
//@structs array(struct array, data: data, size: size)
struct array {
    int *data;
    int size;
    int capacity;
};

//@structs start(create_array)
struct array *create_array(void) { ... }

//@structs op(append, "Append", value: int, array: root)
void append(int value, struct array *array) { ... }

//@structs op(bubble_sort, "Bubble sort", arr: data, arr_size: size)
void bubble_sort(int arr[], int arr_size) { ... }
```

| New annotation or parameter | Meaning |
|---|---|
| `array(struct array, data: data, size: size)` | The struct (or a typedef of a named struct) holding the array's pointer (`data`) and element count (`size`). Same rules as `tree` and `list`: parts in any order, both required, checked against DWARF types, at most one `array` per file. A file can combine `tree`, `list` and `array` |
| An `op` argument of type `data` or `size` | Passes `root->data` or `root->size` at that parameter position; the user isn't asked for it. At most one `data`, one `size` and one `root` per `op`. Requires an `array(...)` annotation in the same file (in any order). When an `op` has `data` or `size` and no `root`, no implicit `root` is prepended |

**In the `structs.visual` section:**

- Top level adds `"array": { "struct", "data", "size" }` or `"array": null`.
- Each operation adds `"params"`: the Wasm parameter kinds in order, each one of `"root"`,
  `"data"`, `"size"` or `"int"`. `"arguments"` still lists only the user-given `int` arguments.
- `"rootAt"` stays the 0-based index of `"root"` in `"params"` (still `0` when an `op` has none of
  `root`, `data`, `size`, giving an implicit leading `"root"`), or `null` when the operation takes
  no `"root"` (e.g. `bubble_sort` has `"rootAt": null, "params": ["data", "size"]`).
- Errors name their line, as before: missing/repeated/unknown parts of `array`, unknown struct or
  field, a second `array`, a second `root`/`data`/`size` in one `op`, an unsupported parameter type
  (saying `int`, `root`, `data` and `size` are supported), or an `op` using `data`/`size` without an
  `array(...)` annotation in the file.

#### Array snapshots and element reads in `openSession` and `recorder`

- `openSession` checks each operation export takes `op.params.length` parameters.
- When `visual.array` is present, `openSession` resolves `visual.array.struct` in `debug.types` and
  checks that `data` is a pointer to an integer type and `size` is an integer type (throwing a clear
  error otherwise).
- During `session.call` on an array session, `createRecorder` receives an array reader for
  `live.root` and attaches `step.array` to every `Step`:
  ```ts
  export type StepArray = {
    /** The `data` pointer as `"0x..."` (`"0x0"` when empty). */
    addr: string;
    /** The array's elements at the start of this statement (reused across unchanged steps). */
    values: readonly number[];
    /** Distinct element indices read by this statement, in the order first read. */
    reads: number[];
  };
  ```
- `step.reads` is unchanged (still deduplicated by `allocation.start`, so all existing debugger and
  BST/list/AVL tests stay untouched). When `step.array` is present, any heap read inside the live
  data buffer `[dataAddr, dataAddr + count * elemSize)` records its element index
  `Math.floor((address - dataAddr) / elemSize)` in `step.array.reads`, each once in the order first
  read, even when another element in the same allocation was already read.
- `Session` adds `array(): number[] | null` (`null` when `visual.array === null`, current elements
  otherwise) and `OperationRun` adds optional `array?: number[]` (present when `visual.array !== null`,
  holding the elements right after the call returns).
- Non-array sessions and `recordRun` leave `step.array` and `run.array` undefined.

#### General `arraySteps` (`client/src/Services/compiler/arraySteps.ts`)

```ts
export type BarTone = 'plain' | 'accent' | 'compare' | 'pointer' | 'danger';
export type DrawnBar = { id: number; value: number; slot: number; tone: BarTone };
export type ArrayStep = { line: number; bars: DrawnBar[] };
```

`arraySteps(run, operation)` turns any `//@structs array(...)` operation's run into `ArrayStep[]`:

1. Returns `[]` if `!('returned' in run.end)`, no step has `step.array`, or the initial array is
   empty.
2. Filters `run.steps` to `step.function === operation.function`, mapping source lines to 1-based
   lines of `operation.code` (`codeLines`) and skipping closing-brace-only lines.
3. Gives each initial slot a stable identity `id` (`0..n-1`). At each stop, compares `before`
   against `after` (next own stop's `array.values`, or `run.array` / final step's `array.values` for
   the last stop):
   - Exactly 2 indices changed and swapped values: swap their `id`s, update values, emit a step on
     `stop.line` with those 2 indices in `'accent'` and all others `'plain'`.
   - Any other value change: update values, emit a step on `stop.line` with the changed indices in
     `'accent'` and all others `'plain'`.
   - No value change, non-empty `step.array.reads`: emit a step on `stop.line` with the read indices
     in `'compare'` and all others `'plain'`.
   - Neither change nor read: skip the stop.
4. If at least one step was emitted and the last step isn't already all `'plain'`, appends one
   resting all-`'plain'` step (on the last stop's line if it contains `\breturn\b`, else on the last
   emitted step's line).

An operation that puts a new buffer in place in two statements, `free(array->data);` then
`array->data = bigger;`, has an empty array between them, and that shows as a step. `sorting.c` uses
`realloc`, which doesn't.

#### `sorting.c`, `sortSteps`, and `sortingProgram` (`client/src/visualiser-src/sorting-visualiser/c/`)

- **`sorting.c`** declares `struct array`, `create_array`, `static void swap(int *a, int *b)`,
  `append`, `bubble_sort`, `insertionSort`, and `selection_sort`.
  - `bubble_sort` (lines 1–13) and `selection_sort` (lines 1–10) match
    `e2e/fixtures/visualiser-code/sorting-algorithms.json` line for line.
  - `insertionSort` (lines 1–11) fixes the two lines in the old snippet that aren't valid C:
    - Line 6: `if (val >= a[j-1]))` → `if (val >= a[j-1])` (removes stray `)`).
    - Line 8: `swap(a[j], a[j-1]);` → `swap(&a[j], &a[j-1]);` (passes addresses, matching
      `bubble_sort` and `selection_sort`).
    - Drops the unused trailing blank line 12; line 11 (`}`) stays line 11.
- **`sortingProgram.ts`** exposes `openSorting()` via `pageProgram`, building any starting array
  with `append`.
- **`sortSteps.ts`** turns a `sorting.c` run into the exact `ArrayStep[]` recorded in the 41 Bubble,
  Insertion and Selection fixtures in `e2e/fixtures/visualiser-steps/sorting-algorithms/`, driven
  from `run.steps` (`line`, `variables`, `array.values`, `array.reads`). `append` uses `arraySteps`,
  and an operation `sorting.c` doesn't have is an error.

Step 8a gave every special case the hand-written page had. [Section 25](#25-what-each-sort-shows-step-8d)
has the ones that are left.

### 23. Merge and Quick in `sorting.c`, and `//@structs code` (step 8b)

`sorting.c` gets the page's two recursive sorts, and `sortSteps` gives every step of their 24
recordings. The page still doesn't use any of it until step 8c, so nothing a user sees changes.

#### `//@structs code(...)`

Both sorts recurse on a range, `quicksort(a, lo, hi)`, and merge sort needs an array to merge into,
so neither can be called with only `data` and `size`. C programs start such a sort from a small
function, and so does this one. The code panel should show the sort and not that function, and for
quick sort it shows two functions, `quicksort` and `partition`:

```c
//@structs op(run_quicksort, "Quick sort", arr: data, arr_size: size)
//@structs code(run_quicksort, quicksort, partition)
void run_quicksort(int arr[], int arr_size) {
    quicksort(arr, 0, arr_size - 1);
}
```

`code(op, function, ...)` names the functions the panel shows for that operation, in order, instead
of its own. The operation's `code` in `structs.visual` is their definitions as written, one after
another with a line break between them and no blank line, and `lines` is still the source line of
each. Nothing else in the section changes, and no operation without a `code` annotation does.

It can come before or after its `op`, and the functions can be defined in any order. The operation's
own function can be one of them. These are errors, on the line of the `code` annotation (the second
one, when there are two):

- no function after the operation
- a function the source doesn't define, or the same one twice
- a second `code` for the same operation
- an operation the file has no `op` for
- a file with no `array` annotation, since only the array steps can show a function other than the
  operation's own

`arraySteps` and `sortSteps` take a run's stops from the lines of the operation's `code`, whichever
function and call they are in. A stop in the operation's own function, when that isn't shown, isn't
a step. If such a function changes the array, `arraySteps` draws the change on the shown stop before
it, as it does for any call into a function that isn't shown, or on the first shown stop when there
is none before.

Stops are told apart by source line alone, so a function that isn't shown must not share a line with
one that is: `int hidden(int *a) { return *a; } int run(int *a) { return hidden(a); }` on one line
gives `hidden`'s stops too.

#### The two sorts in `sorting.c`

The operations are `run_merge_sort`, "Merge sort", and `run_quicksort`, "Quick sort", both on
`arr: data, arr_size: size`. `run_merge_sort` allocates `tmp`, sorts, and frees it. The code shown is
the page's, line for line, except:

| | The page's snippet | `sorting.c` | Why |
|---|---|---|---|
| Merge, line 13 | `if (arr[left] < arr[right])` | `if (arr[left] <= arr[right])` | What the page does: of two equal values it takes the left one, and its comparison counts depend on it |
| Quick, line 17 | `swap(a,i,j);` | `swap(&a[i], &a[j]);` | `swap` takes two addresses, as in the other sorts |
| Quick, line 20 | `swap(a,lo,j);` | `swap(&a[lo], &a[j]);` | The same |

#### `SortStep`

The page draws more for these two than bars in a row, so `sortSteps` gives `SortStep`s:

```ts
export type SortBar = DrawnBar & {
  /** The second row is where merge sort puts the values it merges. */
  row: 'top' | 'below';
  /** The colour of the number under the bar. */
  label: BarTone;
  /** Faded out, as quick sort does to the bars outside the range it works on. */
  faded: boolean;
};
export type SortPointer = { name: 'i' | 'j'; slot: number; tone: BarTone };
export type SortStep = {
  line: number;
  bars: SortBar[];
  /** Quick sort's two pointers, `i` first, or none. A slot can be one past either end of the row. */
  pointers: SortPointer[];
  /** Quick sort's pivot while it partitions, and the comparison this step makes, for the comparison card. */
  trace: StepTrace | null;
};
```

`StepTrace` is the page's (`common/AnimationProducer.ts`), with the same values at every step as
today's page. Bubble, insertion and selection give the steps they gave before, with every bar in the
top row, its label in the bar's tone, nothing faded, no pointers and no trace. `bars` stay in slot
order, top row first. A bar keeps its `id` wherever it goes.

#### How the recorder's stops become these steps

- A loop on one line, such as `while (a[i] <= v && i < j) i++;`, is **one** stop, however often it
  repeats, and `step.array.reads` has each element it read, in order. So one stop can give several
  steps.
- Each call has its own `low`, `high`, `lo`, `hi`, `i` and so on in `step.variables`, so what a stop
  means never depends on which call it is in.
- A variable that a stop should have and doesn't is a bug, so reading one throws and names it. It
  used to give -1, which is a real value of quick sort's `j`.

Step 8b gave every special case the hand-written page had for these two as well.
[Section 25](#25-what-each-sort-shows-step-8d) has the ones that are left.

### 24. The sorting page on `sorting.c` (step 8c)

`GraphicalSortList` runs `sorting.c` for its five sorts and plays the steps with
`SortsStepAnimationProducer`. The page looks and moves as it did, and Structs CRUMBS gets the same
counts. The only thing a user can see is the code panel, which now shows the C that runs. It differs
from the old text in the lines listed in sections 22 and 23, so
`e2e/fixtures/visualiser-code/sorting-algorithms.json` changes in those lines: insertion's 6, 8 and
the blank line 12, merge's 13, and quick's 17 and 20.

Adding, removing, generating and loading values stay as they are. They have no code and no timeline.

#### What `SortStep` gains

A `SortStep` said what the page shows once a step has settled. Playing it takes three more things:

```ts
  /** How long the step takes, and how its colours change. */
  pace: 'beat' | 'pointers' | 'comparison';
  /** Whether stepping stops after the step. If not, the next one follows on by itself. */
  pauses: boolean;
  /** What the sort has counted by the end of the step. */
  counts: Record<string, number>;
```

| `pace` | Colours | The step lasts | Steps |
|---|---|---|---|
| `beat` | At once | 400 ms, whether or not anything moves | Every step that isn't in a row below |
| `pointers` | No change | 300 ms, whether or not a pointer moves | Quick sort's lines 5, 6 and 12, and its pointer moves on 14, 15 and 19 |
| `comparison` | Over 150 ms | 150 ms | Quick sort's comparisons on 14, 15 and 19 |

A step lasts as long as its pace says whatever changes in it, such as a comparison of a bar that
already has the colour. Bars slide in 400 ms, and pointers move, and bars fade, in 300 ms, in
whichever step they do.

**Steps that don't pause.** When merge sort copies `tmp` back on line 24, each bar goes back up from
the second row in a step of its own, left to right, with `pauses: false`. The bars are up before the
next merge's first step. The end of a run is always a stop, whether its last step pauses or not.

**Counts.** `counts` has what the sort has counted by the end of the step, that step included. Structs
CRUMBS shows them:

| Sort | `counts` |
|---|---|
| Bubble | `passes`: passes that have compared something. `swaps` |
| Insertion | `comparisons`: `val >= a[j-1]` on line 6 |
| Merge | `comparisons`: line 13 |
| Quick | `comparisons`: the comparisons of values on 14, 15 and 19 |
| Selection | Nothing, `{}` |

#### `SortsStepAnimationProducer`

`new SortsStepAnimationProducer(elements)` takes the bars as drawn, in slot order.
`play(steps)` adds the steps to the timeline, one sequence each:

- A bar whose tone or label changed is recoloured, one whose slot or row changed slides there, and one
  that started or stopped being faded fades. Nothing else about a bar is animated.
- The second row is `Math.ceil(tallest bar + 42)` below the first, as today.
- The pointers are drawn the first time a step has any, hidden and under slot 0, as today. One that
  changes moves, takes its colour and shows, or hides, in 300 ms.
- The step's line is marked if it isn't already. A step with nothing else to play marks its line.
- `comparisons` is the producer's `counter` and the other counts are its `stepCounters`. `trace` is its
  `stepTrace`.

After `play`, `elements` is in the order of the last step's slots.

It builds on `SortsAnimationProducer`. Fading a bar moves there from the quick sort's producer, and no
motion or time is new.

#### `GraphicalSortList`

- `bubble`, `insertion`, `merge`, `quick` and `selection` run `bubble_sort`, `insertionSort`,
  `run_merge_sort`, `run_quicksort` and `selection_sort` on the page's values. The code panel shows
  `openSorting().code(...)`.
- `validateOperation` refuses a sort when the browser can't open `sorting.c`, with the message the other
  pages give, and one that is too long to record, with "This array is too long to sort here. Try a
  shorter one." It never refuses adding or removing values.

**One difference while the bars fade in.** Pressing Run on bubble sort within 400 ms of the bars
appearing used to leave the first bar's number faint when going back to the start, as each comparison
also faded that number in. The number now fades in with its bar. The hand-written page's own fault, so
it isn't copied.

#### Long arrays

Steps share the bars that didn't change with the step before. Quick sort on 200 sorted values takes
about 20,000 comparisons, and a copy of every bar for each step took 1.5 GB where sharing takes under
0.1 GB. The timeline, which this step doesn't change, is what limits the page: neither the
hand-written page nor this one was ready within 30 s of pressing Run on 100 values in a sort's worst
order. At 60 sorted values quick sort was ready in 6 s, where it took 19 s.

#### What moves and what's recorded

- The hand-written sorts moved to `client/src/test/handWrittenSorts/`, where only tests used them, and
  step 8d deleted them.
- 72 motion recordings of the hand-written page were made before anything changed, in
  `e2e/fixtures/visualiser-motion/sorting-algorithms/`: every sort in `visualiser-cases.ts`, two
  sessions of several sorts in both themes, and three runs on a phone. Adding and removing values play
  no run, so there is no slider to read them with.

### 25. What each sort shows (step 8d)

`sortSteps` matched the hand-written page first (steps 8a to 8c). This step drops the special cases that
came from how that page was written, and deletes the hand-written sorts. Only `sorting.c` is left.

These are all the steps there are. A step is on the line that did what it shows, and a colour stays until
a later step changes it. Lines are those of the operation's `code`.

**Every sort** ends at rest, with every bar plain, in the first row and not faded, and no pointers or trace:

- If the last of the steps below isn't at rest, one more step is. It is on the line where the run stopped
  if that is a `break;` or a `return`, and otherwise on the same line as the step before it.
- A run with none of the steps below, which is any sort of fewer than two values, has that one step,
  on the last line that ran: 2 for bubble and selection sort, 3 for insertion and merge sort, and 4 for
  quick sort.

**Bubble sort**

| Line | What the page shows |
|---|---|
| 5 | The two values compared in `accent`, and every other bar plain |
| 6 | The two swap, and keep their colour |

It ends on line 11, `break;`, after a pass with no swaps. If the passes run out first, it ends on line 6,
as the last pass has one comparison and it swapped.

**Insertion sort.** The part that is sorted is in `accent`, and grows.

| Line | What the page shows |
|---|---|
| 3 | First, bar 0 turns `accent`: one value is sorted. After each pass, the value just placed does |
| 4 | The value to place, in `compare` |
| 6 | The value it is compared with, `a[j-1]`, in `compare` |
| 7 | That one goes back to `accent`: the value stays where it is |
| 8 | The two swap. The value being placed stays `compare`, and the one it passed turns `accent` |

**Selection sort.** The part that is sorted is in `accent`, and grows.

| Line | What the page shows |
|---|---|
| 3 | The smallest value so far, at first `a[i]`, in `pointer` |
| 5 | The value compared with it, in `compare`. The one before it turns plain, unless it became the smallest |
| 6 | A new smallest value in `pointer`. The old one turns plain |
| 8 | The two values that swap, both in `pointer`, and no bar in `compare`. No step if the smallest is already in place |
| 2 | After each round, the value now in place turns `accent`, and every bar after it is plain |

**Merge sort**

| Line | What the page shows |
|---|---|
| 10 | The range about to be merged, `low` to `high`, in `compare` |
| 13 | The two values compared, in `pointer` |
| 14, 16, 19, 20 | The value copied to `tmp`: its bar moves down to `low + k` in the second row, in `accent`, and leaves its place empty. Lines 19 and 20 give one step per value |
| 24 | Each bar goes back up, plain, in steps that don't pause |

`merge_sort` calling itself is not a step.

**Quick sort**

| Line | What the page shows |
|---|---|
| 5 | The pointers go to `lo` (`pointer`) and `hi` (`danger`) |
| 11 | The pivot in `compare` |
| 12 | The `i` pointer goes to `lo + 1` |
| 14, 15, 19 | A step for each comparison, with the value in that scan's colour (`pointer`, `danger`, `compare`), and one for each move of a pointer. On line 19 that is one for `j` being set, even where it stays |
| 16 | When the pointers have met, the smaller part in `pointer` and the larger in `danger`. No step while they haven't |
| 17 | The two values swap, and take their colours with them |
| 20 | The pivot swaps into place. No step if it's already there |
| 21 | `partition`'s range turns plain |
| 6, 7 | The bars outside the range sorted next are faded, with plain labels, and those inside aren't. The pointers go to its ends, which for an empty range can be -1 or one past the row. On line 7 every bar up to and including the pivot is also `accent`, with a plain label |

`quicksort` returning on line 4 is not a step, except as the end of the run.

**Dropped**

| Sort | What the hand-written page showed | What it shows now |
|---|---|---|
| Bubble | Each comparison and swap was two steps, the second only turning bars plain | One step. The next comparison turns the old bars plain |
| Bubble | Ended on `break;` even when that line never ran | Ends there only when it ran |
| Insertion | The same comparison twice, on lines 5 and 6 | Once, on line 6 |
| Insertion | Ended on line 11, the closing brace | Ends on line 3 |
| Selection | A step on line 8 when nothing swapped, which only turned the last value checked plain | That happens on line 2 |
| Selection | Two steps at the end on line 10, the closing brace: every bar `accent`, then plain | One, on line 2 |
| Merge | The range about to be merged was shown on line 1 | On line 10, where the merge starts |
| Merge | The comparison was shown on line 15, `else`, when the right value was taken | Always on line 13, which compares them |
| Merge, bubble and insertion | Nothing to step through with no values, and in merge sort's case with one | One step, as in every sort |
| Quick | A step on line 4 for each range of fewer than two values, with the pointers in `compare` | No step |
| Quick | A step on line 20 when the pivot was already in place | No step |
| Quick | Three motions at the end on line 4: the pointers went, every bar turned `accent`, then plain | One step |

The counts don't change. The recordings of the pages in `e2e/fixtures/` are made again for every sort, and
those of adding and removing values stay as they are.

### 26. The heap page in C (steps 9a to 9c)

The heap page already plays from a log of steps, but the log comes from Rust
(`game-server/crumbs/src/heap.rs`), and the C in its code panel is text that nothing runs.
`stepLines.ts` finds the line to mark by searching that text. These steps make the page run the C it shows.

**The C.** The page's three functions, `insert`, `pop` and `rebuild`, as they are now, with a struct,
`create_heap`, `swap` and an `append` that only builds the starting array:

```c
typedef struct heap {
    int *a;
    int size;
} Heap;
//@structs array(Heap, data: a, size: size)
```

Checked on 28 December 2026 with a throwaway file: the three functions compile word for word, and the
compiler and the recorder need no changes. An insert into 4 keys records 23 stops, a pop from 5 keys 25, and
a rebuild of 15 keys 335.

**Min and max.** The two orders show different code, `<` or `>`. Each gets a file, `max_heap.c` and
`min_heap.c`, and a test checks that nothing but those signs differs.

Both files are in `client/src/visualiser-src/heap-visualiser/c/`. The operations are `append`, `insert`,
`pop` and `rebuild`, each taking `h: root`, and `append` and `insert` a `key: int`. `rebuild` leaves a heap of
its own file's order, whatever order the array was in.

**`heapProgram.ts`** has `openHeap(order: HeapOrder): HeapProgram`, a `PageProgram<HeapOperation, HeapStep>` for
each order, opened the first time it's asked for. It builds the starting array with `append`, so an array that
isn't a heap stays as given. The code of `insert`, `pop` and `rebuild` is the page's snippet of that order.

**`heapSteps(run, operation)`** gives the steps the page plays today, each with the line to mark and the
array once the step is done. This is the list after 9c:

```ts
export type HeapStep = {
  /** The line of the operation's `code` to highlight, from 1. */
  line: number;
  /** The heap's array once the step is done. */
  keys: readonly number[];
} & (
  | { kind: 'append'; key: number; index: number }
  | { kind: 'compareParent'; index: number; parent: number }
  | { kind: 'compareChildren'; index: number; left: number; right: number; best: number }
  | { kind: 'compareChild'; index: number; child: number }
  | { kind: 'swap'; parent: number; child: number }
  | { kind: 'settled' | 'reinserted'; index: number }
  | { kind: 'takeRoot' | 'moveLastToRoot' | 'poppedLast' | 'startRebuild' | 'empty' | 'heapFull' }
);
```

In 9a and 9b these were the Rust log's steps, in its order, without what the page doesn't use (`swap`,
`order`, `from`, and the key anywhere but on `append`). 9c splits `compareChildren` and drops `rebuilt`.

| Operation | Line | Step |
|---|---|---|
| `insert` | 3, `return;` | `heapFull` |
| | 6, `h->a[i] = key;` | `append` |
| | 9, `if (h->a[i] > h->a[p])` | `compareParent` |
| | 10, `swap` | `swap`: `parent` is `p` and `child` is `i` |
| | 13, `break;` | `settled` at `i` |
| | 7, `while (i > 0)`, when `i` is 0 | `settled` at 0 |
| `pop` | 3, `return -1;` | `empty` |
| | 5, `int root = h->a[0];` | `takeRoot`. The root is still in `keys` |
| | 8, `return root;` | `poppedLast` |
| | 10, `h->a[0] = h->a[h->size];` | `moveLastToRoot` |
| | 15, `if (right < h->size && h->a[right] > h->a[best])` | `compareChildren`, when `i` has two children. `best` is the better one, the left on a tie |
| | 18, `if (h->a[best] > h->a[i])` | `compareChild`: `child` is `best` |
| | 19, `swap` | `swap`: `parent` is `i` and `child` is `best` |
| | 25, `return root;` | `settled` at `i` |
| `rebuild` | 7, `h->size = 0;` | `startRebuild`. `keys` is empty |
| | 10, `h->a[i] = old[k];` | `append` |
| | 13 and 14 | `compareParent` and `swap`, as on `insert`'s lines 9 and 10 |
| | 17, `break;`, or 11, `while (i > 0)`, when `i` is 0 | `reinserted` at `i` |

No other line is a step. `append` has none, as it only builds arrays. A run that didn't return gives `[]`.

The drawing, `HeapAnimationProducer` and `heapScene`, stays as it is, so the look and motions do too. No new
annotation is needed for the tree: the page draws it from the array.

**Recordings.** Heaps join the motion recordings of [section 19](#19-recordings-of-the-pages-motion-step-6a),
made from the page before it changes. A sample has the readout, the marked line and every visible shape, so
these recordings cover each settled step too. The cases are every operation in both orders, with sessions of
several operations in both themes and runs on a phone. They include switching the order, a full heap, an
empty one, one key, and equal keys.

**Special cases.** What the page showed that a step for each line that reads or changes the array wouldn't.
They were all matched first, in 9a and 9b. **Decided on 28 December 2026** for 9c:

| | What the page showed | Now |
|---|---|---|
| H1 | In `pop`, choosing the better child (line 15) and comparing it with the key moving down (line 18) were one step on line 18, counted as one comparison | **Dropped.** Each is a step on its own line, and each counts |
| H2 | `rebuild` starts on `h->size = 0;`. Copying the keys to `old` isn't shown | Kept |
| H3 | A key that is in place has a step of its own, which turns it plain, on the line where it stopped: `break;`, `while` or, in `pop`, `return root;` | Kept |
| H4 | `rebuild` ended on its closing brace | **Dropped.** It ends as its last key settles. With no keys, `startRebuild` is its only step |

**Pop's comparisons (9c).** On line 15 the key moving down is in `accent`, the better child in `compare` and the
other in `pointer`, as one step showed them before. On line 18 the other child turns plain, which leaves the two
keys compared. A key with one child has only line 18, as line 15 compares no keys. So `comparisons` goes up by
two for each level with two children, and by one for a level with one. The Rust engine, `heap.rs`, still counts
the two as one `compareChildren`: a puzzle that shows a count beside this page has to settle on one of them.

**The page on it (9b).** `GraphicalHeap` opens the program of the heap's order and plays `heapSteps`' steps:

- `new HeapStepPlayer(scene)` plays them on a drawn heap. `playSteps(steps)` marks each step's own `line`, and
  the drawing, the tones, the focus and the counts are as they were. `GraphicalHeap` gives it the code to show.
- The heap an operation leaves is the last step's `keys`. A switch to the order the heap is already in shows
  `rebuild`'s code and has no steps.
- Keys to insert in order, from New or a link, are inserted by the C too, one `insert` each. `load` and
  `loadKeys` leave out keys past the fifteenth, and a link with more than 15 is ignored, as they were. A saved
  heap or a link that is already a heap is drawn as it stands.
- `validateOperation(command)` refuses with the other pages' message, "Couldn't load the C code. Try again.",
  in a browser that can't open the program the command needs: the heap's own order's, or the one a switch goes
  to. It shows in Operations, whoever asked ([since 11c](#11c-the-strategy-picker-and-the-animated-switch)). Keys to insert then leave an empty
  heap of that order, and one that is drawn as it stands still is.
- The page no longer waits for the crumbs wasm, so it opens without "Loading heap…", and works without that file.
- `HeapOrder` moves to `util/heapState.ts`.

**The Rust heap.** Once the page runs C, nothing on it calls `heap.rs`. The engine stays, as the heap
puzzles in `docs/puzzle-ideas.md` need one that can score answers. Its way into the page is
gone: `runHeapStepLog`, `heapTypes.ts` and `binary-heap` in `step_log_wire.rs`. What it answered is kept in
`e2e/fixtures/heap-runs/rust-heap.json`, which a test replays on the C.

### 27. The hash table page in C (steps 10a to 10c)

The page works as the heap's did before step 9: a step log
from Rust (`game-server/crumbs/src/hash_table.rs`), C that nothing runs in `codeSnippets.ts`, and line numbers
kept by hand in `stepLines.ts`. It is the last page to wait for `crumbs.wasm`.

**The C.** `linear_probing.c`, in `client/src/visualiser-src/hash-table-visualiser/c/`, has the page's `insert`,
`search` and `delete` word for word, the struct, `create_table`, which makes an empty table of 11 buckets, and
a `set` that only builds the starting table, tombstones included:

```c
typedef enum { EMPTY, OCCUPIED, DELETED } State;

typedef struct hashTable {
    int *keys;
    State *state;
    int size;
} *HashTable;

//@structs array(struct hashTable, data: keys, size: size, state: state)

//@structs start(create_table)
HashTable create_table(void) { ... }

//@structs op(set, "Set", ht: root, idx: int, key: int, state: int)
void set(HashTable ht, int idx, int key, int state) { ... }
```

`insert`, `search` and `delete` each take `ht: root, key: int`. Keys are 0 to 99, as the page's form and links
allow. In C, `key % ht->size` is negative for a negative key, which is no bucket.

Checked on 28 December 2026 with a throwaway file: the three functions compile word for word, `printf`, `bool`
and the pointer typedef included, and they run on a table with tombstones. An insert past two full buckets
and a tombstone records 29 stops.

**The `state` part.** `//@structs array(struct hashTable, data: keys, size: size)` gives every key at every step,
but not whether a bucket is empty, full or deleted. Reading that from memory keeps the C as the only thing that
decides it. Working it out from the lines that ran would be a second copy of the rules. So `array` gets one
more part, which is optional:

- `state: <field>` names a pointer to a second array, with as many elements as `data` has. Parts can still be in
  any order. The errors are the ones the other parts have: given twice, a field the struct doesn't have, and an
  unknown part, which now lists `data, size or state`.
- In `structs.visual`, `"array"` is `{ "struct", "data", "size", "state" }`, with `"state": null` when it isn't given.
- `openSession` throws a clear error unless the field is a pointer to an integer type. An enum is one, seen
  through typedefs and qualifiers, and so are `char` and `bool`, as they are for `data`. Its elements can be another
  size than `data`'s. An `__int128` is refused, for `data` and `size` too. A 64-bit value past 2^53 is rounded, as it is
  everywhere in the debugger.
- `step.array.states` has the second array's elements at the start of the statement, and `run.arrayStates` has them
  after the call. Both are there only when the annotation has a `state`. They are `[]` when the array can't be
  read, such as before it is allocated, whether or not `values` can.
- `states` is shared between steps that don't change it, as `values` is, and each is shared on its own. `reads` is
  still only about `data`. A program without a `state` records exactly what it did.

**`PageProgram`** gets a third type parameter, the structure an operation starts from, which is `number[]` unless
given. The hash table's is `HashSlot[]`.

**`hashTableProgram.ts`** has `openHashTable(): HashTableProgram`, a `PageProgram<HashOperation, HashTableStep,
readonly HashSlot[]>`, opened the first time it's asked for. `HashOperation` is `'set' | 'insert' | 'search' | 'delete'`. It
builds the starting table with `set`, so tombstones and keys out of place stay as given, and throws a
`RangeError` for a table that doesn't have 11 slots. The code of the three operations is the page's snippet.

**`hashSteps(run, operation)`** gives the Rust log's steps, in its order, each with the line to mark and the table
once the step is done. The lines were the old page's `lineForStep`'s, until 10c moved the end of a `delete` that stops at
an empty bucket:

```ts
export type HashTableStep = {
  /** The line of the operation's `code` to highlight, from 1. */
  line: number;
  /** The table once the step is done. */
  slots: readonly HashSlot[];
} & HashStep;
```

`HashStep` and `HashSlot` are in `c/hashTableStep.ts` too. Until 10b they were the Rust log's types, in
`Services/crumbs/hashTableTypes.ts`.

| Operation | Line | Step |
|---|---|---|
| All | 2, `int start = key % ht->size;` | `computeHash`: `index` is `start`, and `capacity` is `ht->size` |
| `insert` | 6, the check for `key` | `probe` of a full bucket, whichever key it holds |
| | 10, `target = idx;` | `probe` of the first tombstone. `firstTombstone` is this bucket |
| | 9, the check for a tombstone | `probe` of a tombstone when one is already remembered |
| | 12, the check for an empty bucket | `probe` of an empty bucket |
| | 7, `return;` | `alreadyPresent` |
| | 18, `printf("Table is full\n");` | `tableFull` |
| | 21, `ht->keys[target] = key;` | `place`. `slots` has the key in place, as after line 22 |
| `search`, `delete` | 5, the check for an empty bucket | `probe` of an empty bucket |
| | 8, the check for `key` | `probe` of any other bucket |
| | 9 | `found` in `search`, `markTombstone` in `delete` |
| `search` | 6 and 12, `return false;` | `notFound`, after an empty bucket or after every bucket |
| `delete` | 13, `printf("Not found\n");` | `notFound`, after either |

A `probe` has `index`, `slot`, `probeNumber` from 1, and `firstTombstone`, the first tombstone an `insert` has seen so
far or null, which it always is in `search` and `delete`. `replacedTombstone` says whether the bucket `place`
fills was one. No other line is a step. `set` has none, as it only builds tables. A run that didn't return
gives `[]`.

**Recordings.** Hash tables join the motion recordings of
[section 19](#19-recordings-of-the-pages-motion-step-6a), made from the page before it changes. The cases are
every operation, ending every way it can: a key in its own bucket, past full buckets, round the end of the
table, over a first tombstone with others after it, already there, and into a full table; found at once and
after probing; and not found at an empty bucket and after every bucket. There are sessions of several
operations in both themes, and runs on a phone.

**Special cases**, all matched first, and all three kept. **Decided on 28 December 2026** for 10c:

| | What the page shows |
|---|---|
| T1 | A probe is one step, on the line that settled it. The lines that work out `idx` and the checks that failed aren't shown |
| T2 | On an empty bucket, `insert` shows line 12, and not line 13 choosing it as the target |
| T3 | Placing a key is one step on line 21. Line 22, which marks the bucket full, isn't shown |

**The page on it (10b).** `GraphicalHashTable` runs `linear_probing.c` and plays `hashSteps`' steps. The look,
the motions, the marked lines and the probe count stay as they were.

- `new HashTableAnimationProducer(view, slots)` plays them on a drawn table. `playSteps(steps)` marks each step's
  own `line`. `GraphicalHashTable` gives it the code to show, with `renderCode`.
- The table an operation leaves is the last step's `slots`. The hidden pointer starts under the bucket that
  `computeHash` gives.
- Keys to insert in order, from New or a link, are inserted by the C too, one `insert` each. A key that is already
  there or doesn't fit is left out, as it was. A table to draw as it stands, from a link or a saved state, runs no C.
- `load`, `insert`, `search` and `delete` throw a `RangeError` for a key that isn't a whole number from 0 to 99, and
  change nothing, also in a browser that can't open the C. The page's form and links never give one. The Rust table took any whole number, but in C a
  negative key has a negative remainder, which is outside the array.
- `validateOperation(command)` refuses with the other pages' message, "Couldn't load the C code. Try again.", in a
  browser that can't open the C. Keys to insert then leave an empty table, and one drawn as it stands still is.
- **No page waits for `crumbs.wasm`.** The hash table opens without "Loading hash table…", and works without that
  file. So `requiresWasm` in `topics.ts`, `wasmLoadState.ts`, and the loading and Retry notices of
  `VisualiserProvider` go, and `VisualiserProvider` only makes the session. CRUMBS still loads the file itself.
- `lastProbed` goes from `visualState.ts`, as only the search for a line used it.
- `codeSnippets.ts`, `stepLines.ts`, `hashTableTypes.ts`, `runHashTableStepLog` and `isCrumbsLoaded` go, and so does
  the `step_log` export of `crumbs.wasm` with `step_log_wire.rs`. The engine, `hash_table.rs`, stays: v2's
  strategies are built on it, and its log is what their C will be checked against. What it answered for linear
  probing is kept in `e2e/fixtures/hash-table-runs/rust-hash-table.json`, which a test replays on the C.

**A quirk of the C, fixed in 10c.** `delete` printed "Not found" only after trying every bucket. When it stopped at an
empty one, on line 6, it returned without printing. That line is now `break;`, as in `insert`, so it always gets to
the `printf`. The last step of such a delete is on line 13 and not on line 6. The drawing is the same.

| Step | Scope |
|---|---|
| **10a** | The `state` field, `linear_probing.c`, `hashSteps`, and motion recordings of today's page. Nothing a user sees changes |
| **10b** | The page on that C, with a side-by-side video. `codeSnippets.ts`, `stepLines.ts`, `runHashTableStepLog` and the step log export go, and so does the page's loading screen, as no page waits for `crumbs.wasm` then |
| **10c** | T1 to T3 stay, and the quirk is fixed |

**Hash table v2 comes after.** [`hash-table-v2.md`](hash-table-v2.md) adds separate chaining, quadratic probing and
double hashing, all in Rust. On 28 December 2026 all three and the strategy picker are merged into
`hash-table-v2`, and the animated switch (3c) is on `feat/hash-table-reinsert`. Neither is in `dev`. **Decided that
day:** linear probing is ported first. Then v2 is brought over with each strategy as a C file. Its drawing,
share links and picker are used as they are, and its Rust gives the recordings to check the C against.
Finishing v2 in Rust first was the other choice. It meant three merges with conflicts, more Rust that then
goes, and a port four times the size.

### 28. Hash table v2 in C (steps 11a to 11d)

[`hash-table-v2.md`](hash-table-v2.md) says what the three new strategies do. This says how they are brought over
to C. **Decided on 28 December 2026:**

- **Order:** quadratic probing and double hashing first, then chaining, then the picker with the animated switch.
- **v2's code:** each step copies what it needs from `hash-table-v2`. The branch isn't merged, so its Rust stays
  behind and `game-server/` doesn't change. v2 gets to `dev` through `structs-compiler`.
- **The animated switch:** 11c reuses the behaviour and tests committed on `feat/hash-table-reinsert`, with the keys
  inserted by the C.

| Step | Scope |
|---|---|
| **11a** | `quadratic_probing.c` and `double_hashing.c`, opened by `q…` and `d…` links |
| **11b** | Separate chaining, opened by `c…` links |
| **11c** | The strategy picker, and the switch that re-inserts the keys |
| **11d** | Looks on desktop and phone in both themes, and a tidy |

#### 11a. Quadratic probing and double hashing

**The C.** Each file is `linear_probing.c` with only its probing changed, in all three operations. Everything else,
the annotations included, is the same text, 10c's `break;` in `delete` too:

| File | Change |
|---|---|
| `quadratic_probing.c` | `int idx = (start + i * i) % ht->size;` |
| `double_hashing.c` | A new line 3, `int step = 7 - (key % 7);`, and `int idx = (start + i * step) % ht->size;` |

This is the code v2 shows, apart from that `break;`.

**The program.** `ProbingStrategy` is `'linear' | 'quadratic' | 'double'`, in `c/hashTableStep.ts`. `openHashTable(strategy = 'linear')`
opens that strategy's C the first time it's asked for. Each strategy has its own program, and an error about what
the C does or lacks names its file.

**The steps.** `hashSteps(run, operation, strategy = 'linear')` gives section 27's steps, with two differences:

- **Double hashing** has one more step right after `computeHash`, on line 3: `{ kind: 'computeSecondHash', key, step }`,
  where `step` is what the C worked out, 1 to 7. Every later step is one line further down than in section 27. v2's log
  also has a `modulus`, always 7, which nothing shows, so it isn't carried over. `set` still has no steps.
- **Quadratic probing** can come back to a bucket. A tombstone seen again is a `probe` on line 9, not line 10, as
  `firstTombstone` stays the first one the insert came to, whether that is this bucket or another.

A quadratic insert can be `tableFull` with empty buckets left, after 11 probes.

**The look** is linear probing's: the same buckets, pointer, `DEL`, colours, motions and probe count. `computeSecondHash` moves
nothing and shows no pointer. The wrap arc shows on a probe whose bucket is to the left of the one before it, and
hides on every other step. For linear probing that is still only `10 → 0`.

**State and links**, as v2 has them:

- `ProbingTableState` is `{ strategy: 'quadratic' | 'double', slots }`, in `util/probingState.ts` with `isHashSlotList` and
  `isProbingTableState`. A linear table's saved state is still its bare slots.
- `GraphicalHashTable` keeps the table's strategy. `loadSlots(slots, strategy = 'linear')` draws one. `snapshotState()`
  and `restoreState(state)` keep it, and so do operations, stepping and a change of theme. `load(keys)` makes a linear table.
- **Clear and New keep the strategy.** `emptyVariantState()` is an empty table of it, and `generate()` inserts New's keys
  with it. v2 did this with its picker. Without it, New on a `q…` link would quietly go back to linear probing.
- `validateOperation` refuses only if the table's own C can't be opened.
- A `q` or `d` link is that letter and `s`'s 11 tokens, in either case: `q----------------------` when empty. The
  bare `empty` stays linear. `encodeHashTableSlots(slots, strategy = 'linear')` writes one, and `decodeHashTableShare` reads it as
  `{ kind: 'probing', strategy, slots }`.
- `isValidProbingSlots(slots, strategy)` replaces `isValidLinearProbingSlots`: 11 slots, no key twice, and each key on its own
  probe sequence with no empty bucket before it. A link that fails this is ignored, as an `s` link is.

Nothing on the page leads to the new strategies until 11c's picker. Links are the only way in.

**Checked against v2.** Its page was built from `9d8e2a086` on 28 December 2026, and section 27's 39 motion
recordings were replayed on it. On a desktop, 26 of 34 were the same and the other 8 differed only by 10c's line.
The 5 phone ones differed in the stage's zoom: v2 keeps the row readable on a phone and pans along it, which
came with chaining. This branch zooms out to fit. That is left for 11b and 11d, so v2 is the reference on desktops only.

- **Steps:** v2's Rust log and marked lines, for both strategies, in `e2e/fixtures/hash-table-runs/`, replayed on the C.
- **Motion:** recordings of v2's page in `e2e/fixtures/visualiser-motion/hash-tables/`, replayed on this one.
- The only difference allowed is 10c's: a `delete` that stops at an empty bucket ends on the `printf` line.

#### 11b. Separate chaining

**The C.** `separate_chaining.c` has `insert`, `search` and `delete` as v2 shows them, word for word. The rest is its own:

```c
//@structs list(struct node, value: key, next: next)
struct node { int key; struct node *next; };

typedef struct hashTable {
    struct node *chains[CAPACITY];
    int size;
} *HashTable;

//@structs op(push, "Push", ht: root, idx: int, key: int)
void push(HashTable ht, int idx, int key) { ... }
```

`push` puts a node at the front of a bucket's chain, and only builds the table an operation starts from, as `set` does
for the others. `chains` is an array in the struct and not a pointer to one, so each step's `heap` has every chain's
first node already. The compiler and the session don't change.

**The program.** `c/chainingProgram.ts` has `openChainedTable()`, a `PageProgram<ChainOperation, ChainedTableStep, readonly
(readonly number[])[]>`. `chains[b]` is bucket `b`'s keys, first node first, kept wherever they are. Any number of
chains but 11 is a `RangeError`.

**The steps.** `chainSteps(run, operation, list)` in `c/chainSteps.ts` gives a `ChainedTableStep` for each: a `ChainStep`, the
`line` to mark, and `chains`, the table once the step is done. The types are in `c/chainStep.ts`.

| Step | Line in insert, search, delete |
|---|---|
| `computeHash { key, capacity, index }` | 2, 2, 2 |
| `visit { bucket, position, key }`: `curr` is at a node, which holds `key` | 6, 5, 5 |
| `alreadyPresent`, `found` `{ key, bucket, position }` | 7, 6, none |
| `notFound { key, bucket }` | none, 10, 10 |
| `append { key, bucket, position }`: `position` is the chain's old length | 14 in an empty chain, else 16 |
| `unlink { key, bucket, position }`: the arrow to the node goes past it | 13 for the first node, else 15 |
| `free { key, bucket, position }`: `position` is where the node was | 17 |

No other line is a step, and neither is `while` once `curr` is NULL. `push` has none, and a run that didn't return gives
`[]`. v2's log has these steps, but one `unlink` stood for both of the last two.

**The look** is v2's ([step 1c](hash-table-v2.md#1c-chaining-drawing-and-step-player)), with its layout, motions, marks and
markup. The operations that end at `found`, `alreadyPresent`, `append` or `notFound` get v2's one extra step on the same line, which
turns the chain plain. One thing differs: `curr` and `prev` point at the middle of their node, as they do on this
branch's linked list page. v2's sit a few pixels off, as that page's did then.

**Parts changed a little**, with nothing different on the pages that use them:

- `LinkedListAnimationProducer.setRow(row)`, `GraphicalLinkedListNode.from(value, row?)` and `newHeadArrow(row)` draw a list row anywhere. A
  `ListRow` is `{ x, y }`, and `DEFAULT_LIST_ROW` is where the linked list page has its row.
- `LinkedListDeleteAnimationProducer.pointHeadToNext` takes where the arrow starts, for a bucket's edge.
- `drawBucket` takes where the bucket and its number go.

**State and links**, as v2 has them:

- `ChainedTableState` is `{ strategy: 'chaining', chains }`, in `util/chainedState.ts` with `isChainedTableState`. `GraphicalHashTable`
  restores, runs, snapshots and redraws it, and `data` is its keys, bucket by bucket. `loadChains(chains)` draws one.
- Clear and New keep chaining, as they keep the probing strategies.
- A link is `c`, then the 11 buckets joined by `-`, each its keys as two digits in chain order: `c-1223---------`. An
  empty table is `c----------`. A link with another number of buckets, a key twice, or a key outside its own bucket is ignored.

**A smallest size for lists and hash tables. Decided on 28 December 2026:** the linked list and hash table pages stop
shrinking a drawing at `MIN_READABLE_SCALE`, where a node is 24.33 px wide, as v2 does. CRUMBS' long lists already do, with the
same number. Past that the stage pans, now up and down as well as sideways:

- In a run it keeps the bucket or node being worked on in view, and moves only when that would leave the stage.
- At rest it starts from the drawing's top left. New, Clear and a link start there too, wherever the last drawing was
  panned to, and resizing in the middle of a run keeps the step in view. v2 does neither.
- At a speed above 1× it pans that much faster, as a step lasts less. v2 always takes 420 ms, longer than a step at 5×.
- It pans only in the directions the drawing is too big for. In the other it stays as it was: centred up and down, or
  from the left.
- A drawing that fits at that size or larger looks as it did. v2 also zooms a short list out a little to make room for the
  node a step is about to add. This doesn't.
- A node added far along a long list is in view as it appears, and then the stage goes back to the head for the walk, as in v2.

A topic asks for it with `minScale` in `topics.ts`. Trees and sorting can't have it, as their steps don't say what is
being worked on. Heaps' steps do, but heaps weren't part of the decision, so they still shrink.

**Checked against v2**, as 11a was: its Rust log and marked lines replayed on the C, and motion recordings of its page
at `9d8e2a086`, on a desktop and a phone. The only differences allowed are `unlink` and `free` being two steps, and where the
two markers sit. The phone recordings of section 27's linear table are made again, as the stage now pans there.

#### 11c. The strategy picker and the animated switch

This is v2's picker (step 3b) and the switch committed on `feat/hash-table-reinsert` at `25ee0c161` (step 3c), with the
keys inserted by the C. The shared picker came with the heap, so only the hash table's options are new.

**The picker** is named "Collision strategy", with "Linear probing", "Quadratic probing", "Double hashing" and "Separate
chaining" in that order. They run `switchToLinear`, `switchToQuadratic`, `switchToDouble` and `switchToChaining`, narrated as
"Switch to quadratic probing" and so on. These take no arguments, are hidden from the Operations menu, and were `noTimeline`,
so the stage fits the new layout ([changed in 11d](#11d-looks-and-a-tidy)). `current` reads the strategy from any state `snapshotState` gives, and is `undefined` for
anything else. The options are in `visualiser/topicVariants.ts`, and the heap's move there too.

**A switch on an empty table** draws the new strategy's empty table. It has no steps and no code.

**A switch on a table with keys** is one run, and shows the new strategy's `insert`. `snapshotState` gives the new table as soon as
it starts. The keys go in bucket order, and for chaining each chain goes from its first node. `DEL` marks don't come along. Its steps:

1. **Clear.** The old keys, `DEL` marks and chain nodes fade out. If a row becomes a column, or a column a row, the old buckets fade out as
   the new ones fade in. Otherwise the buckets stay. No line of code is marked.
2. **Each key's insert.** The steps, motions and lines are the ones `insert` has for that key on the table so far, run by the C.
   Between two keys the pointer, the wrap arc and the lit bucket go back to rest, without a step. A probed key's pointer fades in under its home bucket.
3. **Settle.** Everything goes back to rest. The last insert's line stays marked.

Switching to the strategy the table already has does the same, which drops its `DEL` marks. The picker never asks for it.

**A switch that would lose a key is refused.** Seven keys that hash to 0 fit linear probing but not quadratic, and a chained
table can hold more than 11. `validateOperation` runs all the inserts first, and if one ends in `tableFull` it answers
`66 doesn't fit under quadratic probing, so the table stays on linear probing.`, naming the first key that doesn't fit. In a
browser that can't open the new strategy's C it answers "Couldn't load the C code. Try again.", on an empty table too. Nothing
else changes: not the run that is playing, the narration, the drawing, the saved state, the link or the picker.

**Where a refusal shows, on every page.** The error line in Operations shows the last error, whoever ran the command:

- `VisualiserSnapshot.operationError` is `{ status: 'none' } | { status: 'shown'; id; command; message }`. A `run` that returns an error shows
  it, with a higher `id` each time, and one that succeeds clears it. `showOperationError(command, message)` and
  `dismissOperationError()` do the same by hand. Clear, New, loading data and attaching clear it. A change of theme doesn't.
- `useOperation` reads it from the session. Only an error from its own run marks the boxes. Editing a box or choosing
  another operation clears it.
- Each new error scrolls the line into view, at once with reduced motion. On a phone that is a long way down from the picker.
- Screen readers read out each new error, the same one twice too: the line stays in the page while it's empty, and takes no room.
- The picker's own line under itself goes, as the message would show twice. So a heap whose C can't be opened says so in Operations too.

**The header** puts a picker under the brand at 1279px and below, for heaps too. That was 1120px, where four strategies
overlapped the page's other buttons from 1250px down.

**In the code:** `util/tableState.ts` has the table's types, and `rebuildUnder(strategy, keys)`, which gives `{ status: 'refused', key }` or the new
table with each key's steps. `animation-producer/playRebuild.ts` plays it with the two producers that play an operation. The session's
frame loop moves to `sessionTicker.ts`, unchanged, to keep `session.ts` under 300 lines.

**Checked against v2**, as 11a and 11b were: motion recordings of switches on the page built from `25ee0c161`, replayed on this one, between
every two layouts and in both themes. Three differences are allowed:

- `curr` and `prev` sit in the middle of their node, as in 11b.
- From the second key on, v2's pointer fades in with some of the last key's colour. Here it is the probe colour from the
  start, as in an insert. v2's own test for that was never met.
- On a phone, a switch from a row to a column starts from the column's top left, as 11b decided. v2 starts where the row was
  panned to. From a column to a row, both start with the row centred.

#### 11d. Looks and a tidy

At rest all four strategies match the other pages, on a desktop and a phone, in both themes. What is left is where the stage's
camera looks. The rules below are the stage's, so they hold on every page that has a smallest scale (`minScale`): linked lists and
hash tables.

**A switch between a row and a column.** 11c copied v2, which plays a row made from a column at the column's small scale until the
run ends, and jumps to the new place at the start when the whole of the new layout fits.

- The stage moves smoothly to where the run starts, instead of jumping. A page that opens, Clear and New still fit at once, and so
  does a switch on an empty table, which has no run: the new drawing replaces the old one at once.
- The stage fits again when the clear step ends, so a column's row is full size from step 1 on, whatever size the column had. Going
  back to the clear step zooms out again.
- Neither happens to a stage the user has zoomed or dragged since the switch, as before.
- A switch that keeps the row keeps the view too, as an insert does. It used to nudge the row at the start. So the four switches are no
  longer `noTimeline`: a structure names its `layout` (`'row'` or `'column'`), and the stage fits again when a run changes it.

**A row on a phone.** The buttons that zoom take 58px on the right, but only down to 151px from the top. A drawing that is too wide
beside them is no longer panned when all of it fits under them, in the stage's whole width at the smallest scale. It is centred in the
whole width, at the height it had before, or lower if it would come within 9px or so of the buttons. No step moves it. Once
the run ends it is centred again, a few pixels off if the pointer is still there, as on every page.

- A hash table's row with its wrap arc is 328px wide, so it fits a phone from 360px wide up, and no step moves it.
- A list of 6 nodes fits a 390px phone this way too. It was panned before.
- On a narrower phone the row is still panned from bucket to bucket, and the wrap arc is cut off.

**Skip to the end.** Going to the end of a run from more than one step away shows what the last step worked on, if any of it is left in the
drawing. So the node an append adds to a long list is in view, as it is when the run plays to its end. Pressing Fit later still keeps the
middle of the view where it is. CRUMBS doesn't do this: a skip there keeps the node `curr` was on in view, as decided in #90.

**The description** in the structure picker covers all four strategies.

**Checked against 11c:** the motion recordings are made again where the camera moves. Leaving `camera` out, every sample of the new
ones matches, within the tolerance the motion tests have, what 11c expected: the old recording with 11b's and 11c's known differences
from v2 put in. The ones in switches were listed in `e2e/support/motion-switches.ts`. All the recordings of switches are made again
together, moved camera or not, so those differences are in them and the list goes.

## Drawn elements and motions (`.claude/rules/visualisers.md`)

Every element and motion in the compiled BST and linked-list visualisers (and the debugger's tree and list
layers) comes from existing shared parts:

| Element or motion | Existing part |
|---|---|
| Tree node circle & value text | `GraphicalBSTNode.from(value)` / `.drawing(label)` (`GenericGraphicalTreeNode`) |
| Parent → child edges & arrows | `GraphicalBSTNode`'s `leftLineTarget` / `rightLineTarget` & arrow markers |
| Inorder layout & stage bounds | `updateNodePositions` and `treeBounds` in `binary-search-tree-visualiser/util/helpers.ts` |
| Node creation & fade-in | `BSTAnimationProducer.createNode` |
| Node highlight / traversal highlight / duplicate red | `BSTAnimationProducer.highlightNode`, `halfHighlightNode`, `halfHighlightNodeRed`, `unhighlightBST` |
| Edge highlight / show / hide | `BSTAnimationProducer.highlightLine`, `showLine`, `hideLine` |
| Node movement & relayout (rotations, deletes) | `BSTAnimationProducer.updateBST`, `updateNode`, `updateLinesRecursive` |
| Node deletion fade-out | `BSTAnimationProducer.freeNode` |
| List node circle, label & outgoing arrow | `GraphicalLinkedListNode.from(value)` / `.drawing(label)` (`listNodeFontSize`, `cubicPath`) |
| List node creation, movement, deletion & arrow morphing | `LinkedListAnimationProducer` (`createNodeAtSpot`, `moveNodeTo`, `freeNodeDrawing`, `showArrow`, `moveArrow`, `hideArrow`) |
| List pointer marker & names (step 5f) | `pointerMarkers.ts` (`createPointerArrow`, `createPointerLabel`) — same triangle and label style as the list page's `curr` marker, with one arrow per pointed-at node and stacked names below it |
| Colours, strokes, sizes, timings | `canvasTheme` tokens, `common/settings.ts`, `common/constants.ts`, existing 400 ms / 500 ms durations only |
| Page chrome & playback | `Stage`, `Transport`, `Operations`, `DataActions`, `ZoomControls`, `CodePanel` unchanged |
| Pointer names on tree nodes in the debugger (step 4c) | **New small part, agreed on 23 December 2026:** the names of the variables pointing at a node, such as `root` and `n`, centred above it with no arrow. Several names stack. A name moves to the side away from the edge coming in when it would touch it. It uses the font, size and `pointerLabelColor` of the linked list's `curr` and `prev` labels. The linked list's own marker goes below a node, where a tree has edges to its children |

## Step-by-step plan

| Step | Scope | Deliverable |
|---|---|---|
| **1a** | `instrumenter/` memory-read hooks | Call `structs.read(address)` before each `load` and `memory.copy` in the program's own functions, and pass it on from `run.ts` ([details](#5-instrumenter-extensions-instrumenter)). `cargo test` for the import, Vitest running real C for which addresses are reported and when |
| **1b** | `//@structs` annotation parser & `structs.visual` custom section | The instrumenter takes the C source too, reads its `//@structs` annotations, and embeds the `structs.visual` JSON in the `.wasm` ([details](#5-instrumenter-extensions-instrumenter)). `cargo test` for the section and each error, Vitest compiling annotated C in the browser's pipeline |
| **1c** | `bst.c`, compiled by Vite, and the session that runs it | Write `bst.c` with all 7 BST operations, compile it through a `?session` import, run operations on one live tree with `openSession`, and record `step.reads` ([details](#4-persistent-wasm-session-for-interactive-operations-step-1c)). Vitest running the real `bst.c` |
| **2a** | `treeSteps`: from an operation's run to the steps the page shows | A pure function from `OperationRun` to `TreeStep[]` ([details](#6-from-a-run-to-the-steps-the-page-shows-step-2a)). `bstSteps` adds the page's [special case](#the-special-case-on-the-bst-page). Vitest runs the real `bst.c` and compares every step with the page's 63 recordings |
| **2b** | `BSTStepAnimationProducer`: play the steps | Turns `bstSteps`' steps into the page's own animations, with existing motions only ([details](#7-playing-the-steps-step-2b)). Vitest plays it beside today's page and compares the drawing all through each animation. A side-by-side video |
| **3** | The BST page on `bst.c` | `GraphicalBST` runs `bst.c` and plays its steps, in place of the hand-written operations ([details](#8-the-bst-page-on-bstc-step-3)). Vitest plays it beside the hand-written BST, and every existing unit and Playwright test passes unweakened. A video of the page beside the AVL tree at the same speed and theme |
| **4a** | No stop on a branch's closing brace | The debugger no longer stops on `} else {` as it leaves the branch above ([details](#9-no-stop-on-a-branchs-closing-brace-step-4a)). Vitest stepping through every kind of branch and loop, and the GDB comparison of `e2e/programs/bst.c` comes off the known failures |
| **4b** | Find the trees in any C program | `findTrees` works out which structs are tree nodes when nothing is annotated, and `drawForest` lays out every tree on a step's heap ([details](#10-finding-the-trees-in-any-c-program-step-4b)). Vitest compiling and recording real C, with the nodes at every step of `e2e/programs/bst.c` compared with the GDB recording |
| **4c** | Draw it in `/debugger` | Run `e2e/programs/bst.c` in `/debugger` and step through it with the shared tree parts, in SVG.js. A program with a tree and a list shows both ([details](#11-trees-in-the-debugger-step-4c)). Vitest, Playwright e2e and visual checks |
| **4d** | Tell a real 0 from a value never set | The recorder notes which memory the program has written, so `??` only means "not set yet", in trees and lists ([details](#12-a-real-0-in-the-debugger-step-4d)). `cargo test` for the new import, Vitest recording real C, and Playwright, with browser tests for the slider, zoom and typedef'd pointers too |

**Before running C a user wrote in a session** (such as "Edit algorithm"): a loop
on one line whose condition isn't constant, such as `while (a == 1) i++;`,
reports no statements as it repeats, so neither the statement limit nor the time
limit stops it. The debugger has this too, but it runs programs in a worker that
the page stops after a while. A session runs on the page itself and would freeze
it.

## How progress is measured

`.claude/rules/testing.md` applies to every step: tests come first, and a
different agent writes the tests from the spec than writes the implementation.

| Layer | Command | What it checks |
|---|---|---|
| Rust instrumenter | `cd instrumenter && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test` | Read hooks on `Instr::Load`, no hooks in libc, `structs.visual` round-trip, existing DWARF/null/alloc tests |
| Page C checks | `pnpm run verify:c` | The algorithms in the pages' C, for every input up to a size ([what each covers](../verification/README.md)) |
| Client unit tests | `pnpm run instrumenter && cd client && pnpm test` | `openSession` multi-op state & snapshots, `treeSteps` on the real `bst.c` against the page's recordings, `TreeStep` → `BSTAnimationProducer` playback, schema inference (step 4) |
| Client types, lint, build | `cd client && pnpm run tsc && pnpm run lint && pnpm run build` | Type safety, explicit state machines, bundle build |
| Playwright e2e | `pnpm run e2e:typecheck && pnpm run e2e` | All existing BST visualiser behaviours (insert, delete, rotations, traversals, stepping, share links) + new debugger BST stepping & no-vanishing-node checks |
| Visual check | `ui-visual-test` (1440×900, 1280×800, 390×844; light + dark) | Side-by-side comparison of compiled BST vs existing AVL tree at the same speed and theme |

## After v0: linked lists

**Decided on 24 December 2026:** both halves of linked lists move onto the Structs compiler, the
page first and then the debugger. Leaving the debugger's Framer Motion lists as they are, and
moving AVL trees, sorting, hash tables or graphs first, were the other choices. Those come after,
and so does "Edit algorithm" on the visualiser pages.

| Step | Scope | Deliverable |
|---|---|---|
| **5a** | Record what the debugger draws | Every step of every program in `/debugger`, trees and lists, replayed by the browser tests ([details](#13-recordings-of-what-the-debugger-draws-step-5a)) |
| **5b** | `linked_list.c`, and a session that runs it | The page's five operations in real C, `//@structs` annotations for a list, and a session that keeps one live list ([details](#14-linked_listc-and-a-session-with-a-list-step-5b)) |
| **5c** | List steps, and playing them | From an operation's run to the steps the page shows, played with the page's own motions ([details](#15-list-steps-and-playing-them-step-5c)). Checked against the page's 27 recordings, and side by side with today's page |
| **5d** | The linked list page on `linked_list.c` | The same look and motions as today, with its special cases written down as they were for BST ([details](#16-the-linked-list-page-on-linked_listc-step-5d)) |
| **5e** | Where the debugger's lists go | `drawLists`: rows, names and arrows that never overlap, from the look picked on 25 December 2026 ([details](#17-where-the-debuggers-lists-go-step-5e)) |
| **5f** | The debugger's lists on the shared parts | `GraphicalLinkedListNode` and its motions in place of Framer Motion ([details](#18-the-debuggers-lists-on-the-list-pages-parts-step-5f)) |

## After both pages: one version of each

| Step | Scope | Deliverable |
|---|---|---|
| **6a** | Record the pages' motion | Browser tests that notice what the side-by-side tests do ([details](#19-recordings-of-the-pages-motion-step-6a)) |
| **6b** | Delete the hand-written BST and linked list | Only `bst.c` and `linked_list.c` are left. Of the special cases, [one on the BST page](#the-special-case-on-the-bst-page) is kept, and the rest there and [on the linked list page](#special-cases-on-the-linked-list-page) are dropped. The pages' recordings are made again where that changes them |

## Then: AVL trees

**Decided on 27 December 2026:** the AVL tree is next, because it already uses the BST's
drawing and motions. It goes the way the BST did: exactly like today's page first, with the
special cases written down, and then a choice of which to keep.

| Step | Scope | Deliverable |
|---|---|---|
| **7a** | `avl.c` and its steps | The page's five operations in real C, the rules `treeSteps` needs for rotations and the way back up, and `avlSteps` with the page's special cases ([details](#20-avlc-and-its-steps-step-7a)). Checked against the page's 69 recordings |
| **7b** | The AVL page on `avl.c` | `GraphicalAVL` runs `avl.c` and plays its steps, with the same look and motions as today, and the same counts for Structs CRUMBS ([details](#21-the-avl-page-on-avlc-step-7b)). Side by side with the hand-written page, and a video |
| **7c** | Drop the special cases that aren't kept, and delete the hand-written AVL | Only `avl.c` is left |

## Then: sorting algorithms

**Decided on 27 December 2026:** sorting algorithms are next, using the same visual-fidelity-first
approach (match today's 5 sorting pages, step recordings and CRUMBS counts first with special cases
written down, then drop the ones not worth keeping and delete the hand-written code).

| Step | Scope | Deliverable |
|---|---|---|
| **8a** | `//@structs array` + iterative sorts (`bubble`, `insertion`, `selection`) | Array annotations & `data`/`size` params in `instrumenter/` and `openSession`, `step.array` with per-element reads, general `arraySteps`, and `sorting.c` + `sortSteps` verified against all 41 Bubble, Insertion and Selection recordings ([details](#22-sortingc-for-bubble-insertion-and-selection-and-structs-array-step-8a)) |
| **8b** | Recursive sorts (`merge` and `quick`) in `sorting.c` and `sortSteps` | Add `merge_sort` (`below` scratch row) and `quicksort` + `partition` (two-function code panel, `i`/`j` pointers, greyed ranges, comparison card) verified against all 24 Merge and Quick recordings ([details](#23-merge-and-quick-in-sortingc-and-structs-code-step-8b)) |
| **8c** | The sorting page on `sorting.c` | `SortsStepAnimationProducer` and `GraphicalSortList` on compiled `sorting.c`, sorting motion recordings, side-by-side comparison video, and exact CRUMBS sorting counts ([details](#24-the-sorting-page-on-sortingc-step-8c)) |
| **8d** | Drop the special cases that aren't kept, and delete hand-written sorting | Only `sorting.c` is left ([details](#25-what-each-sort-shows-step-8d)) |

## Then: heaps

**Decided on 28 December 2026:** heaps are next, as a heap is an array and its page already draws
the sorting page's bars ([details](#26-the-heap-page-in-c-steps-9a-to-9c)).

| Step | Scope | Deliverable |
|---|---|---|
| **9a** | `max_heap.c`, `min_heap.c` and `heapSteps`, and recordings of today's page | The same steps and lines as the Rust heap gives, for every operation on every small heap and on random ones of up to 15 keys. Motion recordings of the page, made before it changes. Nothing a user sees changes |
| **9b** | The heap page on that C | The same look, motions and counts, checked against the recordings, and a side-by-side video. The text snippets, `stepLines.ts` and the page's way into the Rust heap go |
| **9c** | Choose the special cases to keep | H1 to H4, dropped or kept, with the recordings made again where that changes them |

## Then: hash tables

**Decided on 28 December 2026:** hash tables are next. The page plays a Rust step log and shows its C as text,
as the heap's did ([details](#27-the-hash-table-page-in-c-steps-10a-to-10c)).

| Step | Scope | Deliverable |
|---|---|---|
| **10a** | `linear_probing.c` and `hashSteps`, a `state` field for the array annotation, and recordings of today's page | The same steps and lines as the Rust table gives. Nothing a user sees changes |
| **10b** | The hash table page on that C | The same look, motions and counts, and a side-by-side video. No page waits for `crumbs.wasm` |
| **10c** | Choose the special cases to keep | T1 to T3 stay. `delete` always prints "Not found" for a key that isn't there, with the recordings made again where that changes them |

Hash table v2 follows ([details](#28-hash-table-v2-in-c-steps-11a-to-11d)):

| Step | Scope | Deliverable |
|---|---|---|
| **11a** | `quadratic_probing.c` and `double_hashing.c` | `q…` and `d…` links open and play as they do on `hash-table-v2` |
| **11b** | Separate chaining in C | `c…` links open the column of buckets with their chains |
| **11c** | The strategy picker and the animated switch | Keys are re-inserted one by one, and a switch they don't fit changes nothing |
| **11d** | Looks and a tidy | All four strategies checked on desktop and phone, in both themes |

## Status (29 December 2026)

Steps **1a–11d** above are all merged into `structs-compiler`, along with the
Bombadil debugger update for the SVG.js canvas (PR #333) and the sync from `dev`
through PR #331. All built-in visualiser topics except **Graphs** now run on
compiled C. **Next:** scoping **Graphs Part 2** (weights/direction, BFS & DFS,
Dijkstra — see [`graphs.md`](graphs.md#part-2-extend-it)).
