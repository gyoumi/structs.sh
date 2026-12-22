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
             Visual schema + state differ ──► Visual IR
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

**Leaning:** compiled C replaces the Rust plan. This is confirmed or dropped
before checkpoint 3 here starts, when there is a working C version to judge.
Checkpoints 1 and 2 don't depend on the answer, because they add to the
instrumenter and build a player without changing the BST page. Either way, the rewrite's BST
spec (its 0d) and recordings (0g) are what the new BST page is checked against.

## Checkpoints

```text
1. Multi-op wasm + schema ──► 2. Visual IR + BST player ──► 3. Compiled BST visualiser ──► 4. BST in visual debugger
```

1. **Multi-op wasm + schema.** `instrumenter/` emits memory-read hooks and a
   `structs.visual` custom section from `//@structs` comments. A build script
   compiles `bst.c` to `bst.wasm` at build time, and a persistent Wasm session
   runner invokes exported BST operations on a live heap and records `Step[]`
   per call.
2. **Visual IR + BST player.** A pure state differ turns consecutive `Step[]`
   entries + a tree schema into `VisualOp[]` (`createNode`, `freeNode`,
   `relink`, `highlight`, `unhighlight`, `focusLine`). A generic tree player
   translates `VisualOp[]` into `BSTAnimationProducer` sequences using the
   existing shared visualiser parts.
3. **Compiled BST visualiser.** The BST visualiser runs `insert`, `delete`,
   `rotateLeft`, `rotateRight`, and `inorder`/`preorder`/`postorder` traversals
   from `bst.wasm`. `CodePanel` renders the exact C functions from `bst.c`,
   with line highlights driven straight from DWARF. All existing BST e2e tests
   pass without weakening.
4. **BST in the visual debugger.** The exact same tree schema + state differ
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
  //@structs root(root)
  //@structs op(insert, "Insert", value: int)
  ```
- `CodePanel` shows only an operation's own function, without `//@structs`
  lines. Its text, and the source line each displayed line came from, are in the
  `structs.visual` custom section ([details](#5-instrumenter-extensions-instrumenter)).
- For arbitrary user C in `/debugger`, `//@structs` annotations are optional.
  When absent, the schema resolver infers a `TreeSchema` from `structs.debug`
  (a `struct` with two self-pointer fields and at least one scalar value field)
  and respects any manual override in the Configure panel.

### 2. Build-time compilation for built-in visualisers; runtime for user C

- **Built-in visualisers** compile at build time via `pnpm run algorithms` (or
  an extended `pnpm run instrumenter` script) using local `clang
  --target=wasm32-wasi -g -O0` + `instrumenter`. The client loads only a tiny
  pre-instrumented `.wasm` (~10–30 KB), with zero `clang.wasm` download.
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
  target renderer for Visual IR, rather than expanding the debugger's Framer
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
  Visual IR + SVG.js tree renderer for BST programs (while leaving the
  existing linked-list debugger intact until the post-v0 decision on whether to
  migrate linked lists onto the same renderer).

### 4. Persistent Wasm session for interactive operations

- Add a `WasmSession` wrapper next to `client/src/Services/debugger/wasm/recording.ts`:
  - Instantiates the instrumented `.wasm` once (WASI reactor style: `_initialize`
    instead of `_start`, or a no-op `main` plus exported `structs_*` entry
    points).
  - Keeps the linear memory, `allocations`, and `rememberedStructs` alive
    between user operations (`insert`, `delete`, `rotateLeft`, `rotateRight`,
    traversals, `load`/`clear`).
  - Each `call(opName, ...args)` resets only the per-operation `steps[]`
    buffer, invokes the exported C function, and returns a `Recording` for that
    single operation.
  - Exposes `snapshot()` / `restore(snap)` (cloning `memory.buffer` and
    allocator metadata) for deterministic reset and share-link loading.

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
  - Stores aren't reported, and neither is anything the instrumenter itself
    adds.
  - A read comes after the `structs.line` call of its statement, and in the
    order the program makes them. A read through NULL calls `structs.null()`
    and is never reported.
  - `run.ts` provides the import and passes each read to `onTrace` as
    `{ type: 'read', address }`, with `address` unsigned.
  - `recordRun` ignores reads for now, so what the debugger records and shows
    doesn't change.
- **Reads in a recording (`step.reads: Addr[]`, step 1c):** the recorder keeps
  the reads that fall inside a tracked heap allocation, as that node's base
  address, on the step that was running. This gives traversal and comparison
  highlights (`if (value < node->value)`) without highlight calls in the C.
- **`structs.visual` custom section (step 1b):** the instrumenter takes the C
  source along with the wasm, reads its `//@structs` annotations, and adds a
  `structs.visual` section to the wasm it returns.
  - A program with no annotations gets no section, and comes out exactly as it
    would have without its source. So does a program with no debug info.
  - An annotation is a `//` comment that starts with `//@structs`, followed by
    a space, a tab or the end of the line, with no code before it on its line.
    The same text inside a string or a block comment isn't one. Spaces between
    the parts don't matter, and a label is any text without a double quote.

    | Annotation | Meaning |
    |---|---|
    | `tree(struct node, value: value, left: left, right: right)` | The struct (or a typedef of it) that is a tree node, and its fields for each part. The three parts can be in any order, and all are needed |
    | `root(root)` | The variable that holds the tree's root |
    | `op(insert, "Insert", value: int)` | An operation: the C function shown for it, its label, and the arguments the user gives, in order. Arguments are optional, and `int` is the only type |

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
    `root`, a second `op` for a function, or an annotation that shares its line
    with code. When there are several, the error is for the first line with one.
    `compileAndInstrument` returns it as a failed compile.
  - Only the source has to define an operation's function: a prototype or a
    call doesn't count, and the compiled program may have dropped it.
  - Not checked here: that `root` names a real variable, that an operation's
    arguments match its function's parameters, and that its function is
    exported. Step 1c does these, as it's the first to use them.
  - `readVisualSection(module)` (`visualSection.ts`, next to
    `debugSection.ts`) returns the section, or `null` when there is none.
- **Backward compatibility:** Existing debugger programs without `structs.visual`
  record and show exactly what they do today. `structs.read` is always
  imported, so every host has to provide it, even if it ignores it.

### 6. Visual IR & Tree State Differ

A pure TypeScript module (`client/src/Services/compiler/visualIr.ts` and
`treeDiff.ts`):

- **Tree snapshot projection (`projectTree(step, schema)`):**
  - Reads the root pointer (from the declared global/parameter or inferred
    frame variable) and every live heap struct matching `schema.structType`
    (reachable from root or any in-scope stack pointer, so detached nodes
    mid-rotation or newly `malloc`ed nodes before linking stay visible).
  - Extracts `{ addr, value, left: Addr | null, right: Addr | null }` and active
    pointer labels (`node`, `new_root`, etc.).
- **State differ (`diffTreeSteps(steps, schema)` → `VisualStep[]`):**
  For each step transition `prev → next`:
  1. `focusLine(snippetLine)` from DWARF line mapping.
  2. `createNode(addr, value)` for each new heap node address.
  3. `highlight(addr, tone)` for nodes read on this line (`step.reads`) or
     matched (`value == node->value`), and `highlightEdge(parent, side)` when
     traversing `node->left` / `node->right`.
  4. `relink(parent, side, child)` when `left` or `right` pointer changes
     (including rotations and `tree_join`).
  5. `freeNode(addr)` when an address disappears via `free()`.
  6. `relayout()` whenever the tree topology changed, recomputing inorder
     positions (`updateNodePositions`) and `treeBounds`.
  7. `unhighlightAll()` at operation end.
- **Noisy statement coalescing:** Consecutive steps that produce no visual
  change and sit on boilerplate lines (such as returning unchanged pointers up
  the recursion stack) can be collapsed or kept as brief line-focus beats so
  the visualiser matches the pacing of existing BST operations.

## Drawn elements and motions (`.claude/rules/visualisers.md`)

Every element and motion in the compiled BST visualiser comes from existing
shared parts:

| Element or motion | Existing part |
|---|---|
| Tree node circle & value text | `GraphicalBSTNode.from(value)` (`GenericGraphicalTreeNode`) |
| Parent → child edges & arrows | `GraphicalBSTNode`'s `leftLineTarget` / `rightLineTarget` & arrow markers |
| Inorder layout & stage bounds | `updateNodePositions` and `treeBounds` in `binary-search-tree-visualiser/util/helpers.ts` |
| Node creation & fade-in | `BSTAnimationProducer.createNode` |
| Node highlight / traversal highlight / duplicate red | `BSTAnimationProducer.highlightNode`, `halfHighlightNode`, `halfHighlightNodeRed`, `unhighlightBST` |
| Edge highlight / show / hide | `BSTAnimationProducer.highlightLine`, `showLine`, `hideLine` |
| Node movement & relayout (rotations, deletes) | `BSTAnimationProducer.updateBST`, `updateNode`, `updateLinesRecursive` |
| Node deletion fade-out | `BSTAnimationProducer.freeNode` |
| Colours, strokes, sizes, timings | `canvasTheme` tokens, `common/settings.ts`, `common/constants.ts`, existing 400 ms / 500 ms durations only |
| Page chrome & playback | `Stage`, `Transport`, `Operations`, `DataActions`, `ZoomControls`, `CodePanel` unchanged |
| Debugger pointer labels (checkpoint 4 only, if shown on tree nodes) | **New small part (only if enabled in debugger mode):** pointer tag under a `GraphicalBSTNode`, styled with `canvasTheme.pointer` and `textStyle` — needed only because the BST visualiser has no stack-variable pointer labels today, whereas the debugger shows local variables like `root` / `n`. |

## Step-by-step plan

| Step | Scope | Deliverable |
|---|---|---|
| **1a** | `instrumenter/` memory-read hooks | Call `structs.read(address)` before each `load` and `memory.copy` in the program's own functions, and pass it on from `run.ts` ([details](#5-instrumenter-extensions-instrumenter)). `cargo test` for the import, Vitest running real C for which addresses are reported and when |
| **1b** | `//@structs` annotation parser & `structs.visual` custom section | The instrumenter takes the C source too, reads its `//@structs` annotations, and embeds the `structs.visual` JSON in the `.wasm` ([details](#5-instrumenter-extensions-instrumenter)). `cargo test` for the section and each error, Vitest compiling annotated C in the browser's pipeline |
| **1c** | Build-time `bst.c` → `bst.wasm` + `WasmSession` | Write COMP2521 `bst.c` covering all 7 BST operations (`insert`, `delete`, `rotateLeft`, `rotateRight`, `inorder`, `preorder`, `postorder`), compile at build time, run via persistent `WasmSession` with snapshot/restore, and record `step.reads` |
| **2a** | Tree schema inference + `diffTreeSteps` → `VisualOp[]` | Pure TypeScript projection & state differ from `Step[]` to `VisualStep[]`; Vitest tests against real recorded `bst.wasm` runs (insert, duplicate, delete 0/1/2 children, left/right rotations, traversals) |
| **2b** | `VisualOp` player (`createNode` and `freeNode` are already on `BSTAnimationProducer`) | Adapt `VisualStep[]` onto `BSTAnimationProducer` + `GraphicalBSTNode` with zero new duration constants or bespoke shapes |
| **3** | Wire compiled `bst.wasm` into the BST visualiser | Replace hand-coded TS BST operations & `codeSnippets.ts` with `bst.wasm` + `VisualOp` player; verify parity against all existing BST unit & Playwright e2e tests, plus side-by-side screenshots/video against AVL tree |
| **4** | Wire tree schema + SVG.js tree player into `/debugger` | Run `e2e/programs/bst.c` in `/debugger`, auto-infer tree schema from `structs.debug`, render and step through it with the shared tree renderer; add Playwright e2e + visual checks |

**Fix before step 3:** after a recursive `insert` returns, the debugger also
stops on `} else {`, which GDB doesn't do (`e2e/known-failures/wasm.json`). The
compiled BST page would highlight that line too.

**Watch for in step 1c:**

- Each `malloc` is reported as `allocated` twice with the same pointer.
- The linker drops functions nothing calls, so operations have to be exported.
- `structs.debug` lists only variables in a function's frame, so it doesn't say
  where a global `root` lives.
- The BST page's `delete` snippet has a leftover comment from a 2025 event
  (`// DOD{...}`, #762). Decide whether `bst.c` keeps it.

## How progress is measured

`.claude/rules/testing.md` applies to every step: tests come first, and a
different agent writes the tests from the spec than writes the implementation.

| Layer | Command | What it checks |
|---|---|---|
| Rust instrumenter | `cd instrumenter && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test` | Read hooks on `Instr::Load`, no hooks in libc, `structs.visual` round-trip, existing DWARF/null/alloc tests |
| Client unit tests | `pnpm run instrumenter && cd client && pnpm test` | `WasmSession` multi-op state & snapshots, schema inference, `diffTreeSteps` on real `bst.wasm` recordings, `VisualOp` → `BSTAnimationProducer` playback |
| Client types, lint, build | `cd client && pnpm run tsc && pnpm run lint && pnpm run build` | Type safety, explicit state machines, bundle build |
| Playwright e2e | `pnpm run e2e:typecheck && pnpm run e2e` | All existing BST visualiser behaviours (insert, delete, rotations, traversals, stepping, share links) + new debugger BST stepping & no-vanishing-node checks |
| Visual check | `ui-visual-test` (1440×900, 1280×800, 390×844; light + dark) | Side-by-side comparison of compiled BST vs existing AVL tree at the same speed and theme |

## Post-v0 decision gate

Once checkpoints 1–4 are complete, review the compiled BST visualiser and the
BST debugger side by side and decide:

1. **Migrate Linked Lists onto the Structs compiler** (replacing both the
   hand-coded TS linked-list visualiser and the debugger's Framer Motion
   linked-list canvas with one compiled `linked_list.c` + shared SVG.js list
   player), **or**
2. **Keep the debugger's Framer Motion canvas for linked lists** and continue
   adding compiled visualisers (AVL, sorting, hash tables, graphs) first, plus
   enabling in-browser **"Edit algorithm"** on compiled visualisers via
   `clang.wasm`.
