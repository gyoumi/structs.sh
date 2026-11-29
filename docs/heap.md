# Binary heap visualiser (v1)

This is the plan for the second step-log visualiser in `structs.sh`: a
**binary heap** that can be switched between a min-heap and a max-heap. It
shows insert, pop and switching between the two orders, drawing the heap as a
tree and as the array underneath it at the same time. Its operations run in
Rust, compiled into the existing `challenges.wasm`, through the step-log path
the hash table built (`docs/hash-table.md`).

The hash table proved that a step log can drive a visualiser. The heap is the
second user of that path, so it tests whether the path is general and not
shaped around one structure. The heap is also the priority queue that
Dijkstra (stage 2, step 4 in `docs/roadmap.md`) needs, and most of the heap
templates in `docs/puzzle-ideas.md` need a heap engine that the daily game can
reuse.

Build heap (bottom-up heapify), heapsort, changing a key's priority and daily
puzzle templates are left for later (see "Follow-ups").

None of the decisions below are final. Change this document when they change.

## Branches

- `heap` is the parent branch. It was cut from `hash-table`, not `dev`,
  because the step-log path (`step_log_wire.rs`, the `step_log` export, the
  `snapshotState`/`restoreState` hooks and the step player behind
  `AnimationProducer`) exists only there so far.
- Each step is one PR into `heap`, following `ship-a-step`.
- After each hash table PR merges into `hash-table`, merge `hash-table` into
  `heap`. Once `hash-table` has merged into `dev`, merge `dev` into `heap`
  instead, and from then on `heap` merges into `dev`.
- `heap` can't merge into `dev` before `hash-table` does.
- Pushes to `heap` don't deploy. `pre-merge` and `e2e` run on PRs into it as
  usual.

### Staying clear of the hash table

The hash table work is still going on, so the heap doesn't edit the files it
owns until checkpoint 3:

- Checkpoints 1 and 2 add new files only. The shared files they touch are one
  `pub mod heap;` line in `lib.rs`, one variant in `step_log_wire.rs` and one
  function in `challenges.ts`.
- Checkpoint 3's wiring (`typedefs.ts`, the factory, `topics.ts`,
  `VisualiserProvider`, `VisualiserHeader.tsx`, `ui/StructureArt.tsx`) waits
  until hash table step 3b is on `hash-table`. The heap then adds itself to
  the WASM-backed topic path that 3b builds, and doesn't build a second one.

## How progress is measured

`.claude/rules/testing.md` applies throughout. Tests come first, written by a
different agent from the one writing the code.

| Layer | Runner | What it checks |
|---|---|---|
| Rust heap and step log | `cargo test` (`game-server/challenges/tests/heap_*.rs`) | Sift up, sift down, ties, min and max order, a full heap, an empty heap, the exact step sequence |
| WASM boundary | Vitest (`client/src/Services/challenges/challenges.heap.test.ts`) | The real `challenges.wasm` `step_log` export with `algorithm: "binary-heap"`, and the decoded replies |
| Step player | Vitest (`client/src/visualiser-src/heap-visualiser/`) | `GraphicalHeap` driving `VisualiserController`: tree and array in step, code-line highlights, stepping both ways, re-theme mid-run, switching order, share encoding |
| Browser behaviour | Playwright (`e2e/tests/heap.spec.ts`) | The user-facing spec, written at the start of checkpoint 3 |
| Visual quality | Screenshots (desktop and `390px` phone, light and dark) | Tree layout, array strip, the comparison and swap highlights, the order toggle |

Each checkpoint's **Done when** is a count of passing behaviours in one of
these suites.

## Checkpoints

```
Today ──► 1. The engine answers ──► 2. It plays ──► 3. It's in the app ──► Goal: into dev
           └──────────── tidy step at the end of each, tidy checkpoint before the goal ────────────┘
```

### 1. The engine answers

A TypeScript call into `challenges.wasm` inserts into, pops from or rebuilds a
min-heap or max-heap and gets back the new array and the step log that
produced it.

The hash table already took the risk out of the WASM boundary, so this
checkpoint is small. It comes first because checkpoint 2 has nothing to play
without it, and because it shows early whether `step_log_wire.rs` takes a
second algorithm cleanly. If adding the heap means reshaping the wire format,
that change goes to the hash table thread before more is built on it.

**Done when** every behaviour in `tests/heap_*.rs` and
`challenges.heap.test.ts` passes, with `cargo clippy` clean for
`wasm32-unknown-unknown`.

**Status:** done. 1a (#108), 1b (#109) and the tidy 1c (#110).

### 2. It plays

`GraphicalHeap` draws the heap as a tree with the array beneath it. Each
comparison highlights the same two keys in both views, and each swap moves
them in both. The C code panel follows along, and the order toggle switches
between min and max. All of it is driven by `VisualiserController` in Vitest,
before there's a route.

This is where the new risk is: two views of one structure animating in step,
a swap that has to look right in both, and a toggle that changes the code and
the heap. It comes before the wiring so that layout problems are found while
nothing else depends on the layout.

**Done when** every behaviour in the heap visualiser's Vitest suite passes, and
screenshots from the test harness have been looked at.

**Status:** in progress. 2a (#111) and 2b (#112) done.

### 3. It's in the app

The heap is live at `/visualiser/heaps`, with a min | max toggle in the
header, a drawing in the landing page's structure picker, the WASM loading and
retry states from hash table 3b, both themes, phone and desktop layouts, and
share links that keep the heap's order.

This is the largest checkpoint, and it waits on the hash table: its wiring
reuses what hash table 3b adds.

**Done when** every behaviour in `e2e/tests/heap.spec.ts` passes in CI, and
desktop and `390px` phone screenshots in both themes have been checked.

**Status:** not started. Blocked on hash table step 3b.

### Goal: into dev

`heap` merges into `dev` after `hash-table` has, with every check green, and
`docs/roadmap.md` lists the heap.

---

## Checkpoint 1, step by step

```
1a. Rust heap module ──► 1b. step_log variant & TS bridge ──► 1c. Tidy
```

### Decisions

Agreed on 28 November 2026:

- **Step log, built from `hash-table`.** The heap uses the hash table's
  step-log path and doesn't edit it.
- **Min and max with a toggle.** Every operation takes the order as an input.
  The Rust code has one comparison helper that both orders go through, so no
  operation is written twice.
- **Insert and pop, plus the rebuild below.** Pop removes the root. Build
  heap, heapsort and changing a key's priority are follow-ups.
- **0-indexed array.** The children of `i` are `2i + 1` and `2i + 2`, and its
  parent is `(i - 1) / 2`. This matches LeetCode, Python's `heapq` and C++'s
  `priority_queue`.
- **Switching order rebuilds the heap, animated.** The keys are re-inserted
  one at a time, in array order, under the new order. That's a third
  operation, `Rebuild`, and it's in the Rust engine so its steps come from the
  same step log as insert and pop. (Agreed while planning checkpoint 2, but it
  belongs in checkpoint 1's contract.)
- **Capacity of 15.** That's four full levels, so the tree fits on a phone at
  the size the BST nodes use. Inserting into a full heap stops with
  `HeapFull`.
- **Duplicates allowed.** A priority queue holds equal priorities. Equal keys
  never swap: sift up stops at an equal parent, and sift down stops when
  neither child is strictly better.
- **On a tie between two children, sift down picks the left.**
- **Rust checks its input.** A request whose array isn't a valid heap for its
  order is rejected with an error naming the first index that breaks the heap
  property. That catches a drawing bug that corrupts the array before it
  reaches the engine.
- **The visualiser takes keys `0..99`,** the same as the keypad and the
  two-digit share encoding. Rust accepts any `i32`.

### 1a. Rust `heap` module

**Done in #108.**

Add `game-server/challenges/src/heap.rs` (`pub mod heap;` in `lib.rs`) and
its tests in `game-server/challenges/tests/heap_*.rs`. The test writer writes
the tests from the contract below. The implementer writes `src/heap.rs`
without reading them.

**Public interface** (serde attributes as in `hash_table.rs`: tagged by
`kind`, camelCase, `deny_unknown_fields`):

- `pub const DEFAULT_CAPACITY: usize = 15;`
- `HeapOrder`: `Min`, `Max` (on the wire, `"min"` and `"max"`).
- `HeapOp`: `Insert { key: i32 }`, `Pop`, `Rebuild`. For `Rebuild`, `items`
  is a heap of the *other* order, and `order` is the order to rebuild it in.
- `HeapStep`, describing only what the algorithm did, with no line numbers:
  - `Append { key, index }`: insert puts `key` at the end of the array.
  - `CompareParent { index, parent, swap: bool }`: one sift-up comparison.
    `swap` is true when the key at `index` is strictly better than its
    parent's.
  - `TakeRoot { key }`: pop removes the root.
  - `MoveLastToRoot { key, from }`: pop moves the last key to the root. It
    isn't emitted when the heap had one key.
  - `CompareChildren { index, left, right: Option<usize>, best, swap: bool }`:
    one sift-down comparison. `best` is the better child (left on a tie), and
    `swap` is true when it's strictly better than the key at `index`. It's
    emitted only when `index` has a left child.
  - `Swap { parent, child }`: used by both sift up and sift down.
  - `StartRebuild { order }`: a rebuild empties the heap. Then each key in
    the old array goes through `Append`, `CompareParent` and `Swap` as an
    insert does, ending with `Reinserted { key, index }` instead of `Settled`.
  - The step log ends with exactly one of these terminal steps:
    - `Settled { key, index }`: the inserted key, or the key moved to the
      root, has stopped at `index`.
    - `PoppedLast { key }`: a pop emptied the heap.
    - `Empty`: a pop on an empty heap.
    - `HeapFull { key }`: an insert into a full heap.
    - `Rebuilt { order }`: a rebuild finished. A rebuild of an empty heap is
      `StartRebuild` followed by `Rebuilt`.
- `HeapRunResult`: `items: Vec<i32>`, `steps: Vec<HeapStep>`,
  `comparisons: u32`, `swaps: u32`, and `popped: Option<i32>`.
- `pub fn run(order: HeapOrder, capacity: usize, items: &[i32], op: HeapOp) -> Result<HeapRunResult, String>`
  rejects `capacity == 0`, `items.len() > capacity` (naming both numbers), and
  an `items` that isn't a heap for `order`, or for the other order when the
  operation is `Rebuild` (naming the index and its parent).

**Exact step order.** "Better" means strictly greater for a max-heap and
strictly smaller for a min-heap, so equal keys are never better than each
other.

- **Insert**, when `items.len() == capacity`: the log is `[HeapFull { key }]`
  and `items` is returned unchanged. Otherwise `Append { key, index: len }`,
  then, while `index > 0`, `CompareParent { index, parent, swap }`. When
  `swap` is true, `Swap { parent, child: index }` follows and the key moves up
  to `parent`. When it's false, sifting stops. The log ends with
  `Settled { key, index }` at the key's final index.
- **Pop**, on an empty heap: `[Empty]`. On a heap of one key:
  `[TakeRoot { key }, PoppedLast { key }]`. Otherwise `TakeRoot { key: root }`,
  `MoveLastToRoot { key: last, from: len - 1 }`, then, while the moved key's
  index has a left child in the shrunk heap,
  `CompareChildren { index, left, right, best, swap }`. When `swap` is true,
  `Swap { parent: index, child: best }` follows and the key moves down to
  `best`. When it's false, sifting stops. The log ends with
  `Settled { key, index }`. `popped` is the old root on a successful pop and
  `None` otherwise.
- **Rebuild**: `StartRebuild { order }`, then, for each key of the old
  `items` in index order, the same `Append`, `CompareParent` and `Swap` steps
  an insert into the heap built so far would emit, ending with
  `Reinserted { key, index }` instead of `Settled`. The log ends with
  `Rebuilt { order }`.
- `comparisons` counts `CompareParent` and `CompareChildren` steps, and
  `swaps` counts `Swap` steps.
- On the wire: `HeapOrder` is the plain string `"min"` or `"max"`. `HeapOp` is
  `{"kind": "insert", "key": 5}`, `{"kind": "pop"}` or `{"kind": "rebuild"}`.
  Steps look like `{"kind": "compareChildren", "index": 0, "left": 1,
  "right": null, "best": 1, "swap": true}`, with a missing `right` written as
  `null` rather than left out. `HeapRunResult` is `{"items": [..],
  "steps": [..], "comparisons": 2, "swaps": 1, "popped": null}`.
- `HeapOrder`, `HeapOp` and `HeapStep` derive `Debug`, `Clone`, `PartialEq`,
  `Eq`, `Serialize` and `Deserialize`. `HeapRunResult` derives `Debug`,
  `Clone`, `PartialEq`, `Eq` and `Serialize`.
- Validation runs in this order: `capacity == 0`, then too many items, then
  the heap check, for every operation (including a pop on an empty heap and
  an insert into a full one). The capacity error contains the word
  "capacity" and doesn't depend on the items. The heap check names the
  smallest index `i` whose key is better than its parent's (for `Rebuild`,
  better under the other order) and that index's parent, and doesn't name any
  later bad index. Numbers in errors are written as plain decimal numbers.
- An insert into a full heap isn't an error: it's `Ok` with `[HeapFull]`. A
  rebuild of a full heap rebuilds normally.
- `HeapOrder` is case-sensitive: `"Min"`, `"MAX"` and `0` are rejected.
  Variants with fields reject unknown fields and require every field. Serde
  ignores extra keys on tagged unit variants (`pop`, `rebuild`, `empty`),
  and that's allowed.
- `HeapRunResult`'s JSON has exactly the fields `items`, `steps`,
  `comparisons`, `swaps` and `popped`. `popped` is `None` for insert, rebuild
  and a pop on an empty heap.
- A capacity above 15 is allowed, and nothing depends on it.

**Behaviours the tests cover**, each for both min and max. They're split
across `tests/heap_insert.rs`, `heap_pop.rs`, `heap_rebuild.rs`,
`heap_validation.rs`, `heap_invariants.rs` and `heap_wire.rs`, with helpers
in `tests/common/`, to stay under the 500-line limit for test files:

- Insert into an empty heap.
- Insert that stops at once, sifts part of the way, or sifts all the way to the
  root.
- Insert of a key equal to its parent, which doesn't swap.
- Insert into a full heap, which returns `HeapFull` and leaves the array as it
  was.
- Pop from a heap of one key (`PoppedLast`) and from an empty heap (`Empty`).
- Pop where the moved key sifts down past nodes with two children, nodes with
  only a left child, and a tie between the children.
- The same keys inserted as a min-heap and as a max-heap give mirror-image
  results.
- Rebuild from max to min and from min to max: the result is a valid heap of
  the new order, holding the same keys, built by inserting them in their old
  array order. Rebuilding an empty heap and a heap of one key.
- Every request is rejected that should be: capacity 0, too many items, an
  array that isn't a heap.
- Step log invariants: the terminal step comes last and only once,
  `comparisons` and `swaps` match the steps, and every `Swap` follows a compare
  step with `swap: true`.
- The camelCase JSON shape on the wire.

**You'll know it's done when** `cargo fmt --check`,
`cargo clippy --all-targets -- -D warnings` and `cargo test` pass in
`game-server/` and PR 1a merges into `heap`.

### 1b. `step_log` variant and TypeScript bridge

**Done in #109.**

- Add a `BinaryHeap { order, capacity, items, op }` variant, tagged
  `"binary-heap"`, to `StepLogRequest` in
  `game-server/challenges/src/step_log_wire.rs`, and dispatch it to
  `heap::run`. Update the request list in `wire.rs`'s module docs.
- Add `client/src/Services/challenges/heapTypes.ts`, with types matching the
  Rust ones, and `runHeapStepLog(request)` in `challenges.ts`. It's synchronous
  once `loadChallenges()` has resolved, like `runHashTableStepLog`.
- Add Rust wire tests and Vitest contract tests
  (`challenges.heap.test.ts`) against the real `challenges.wasm`, covering
  both orders, all three operations, a full heap, an empty heap and every
  rejected request.

**You'll know it's done when** `pnpm run challenges`,
`cargo clippy -p daily-challenges --release --target wasm32-unknown-unknown -- -D warnings`,
`cargo test` and `cd client && pnpm test` all pass, and PR 1b merges into
`heap`.

### 1c. Tidy

**Done in #110.** Doc comments that only repeated a name are gone,
`push` is `push_and_sift_up`, and 63 heap tests became 57 with the same
coverage of `heap.rs`.

Run the tidy rules over checkpoint 1's files. Open a PR into `heap` if
anything changes. Otherwise record it here as done with no PR.

---

## Checkpoint 2, step by step

```
2a. Share encoding & order state ──► 2b. Tree and array renderer ──► 2c. Step player & GraphicalHeap ──► 2d. Tidy
```

### Decisions

Agreed on 28 November 2026:

- **Switching order is an animated rebuild** (the `Rebuild` operation from
  checkpoint 1). Its title in the code panel is "Switch to min-heap" or
  "Switch to max-heap". Switching mid-run behaves the same as starting any
  other operation mid-run.
- **The array sits under the tree**, on desktop and on phones alike. There's
  one layout to test.
- **A swap moves both views at once.** The two tree nodes trade places along
  their edge while the two array cells slide past each other.
- **The views are linked by colour, not lines.** The node and cell being
  compared share a highlight colour. Other nodes have no index labels, which
  keeps a heap of 15 keys readable.
- **No step-by-step text line.** The code panel's title names the operation
  ("Insert 42", "Pop"), as it does for linked lists, BSTs, AVL trees and
  sorting. The hash table's banner isn't copied.
- **It opens with 7 random keys in a max-heap**, which is a full three-level
  tree. `Clear` empties it.
- **Share links carry the order as a prefix**, for example `max-340712`
  (two-digit keys in array order). A plain key list such as `120734` inserts
  the keys in order into a max-heap. A link whose keys aren't a valid heap of
  its order loads by inserting them in order too.

### 2a. Share encoding and order state

**Done in #111.**

Pure TypeScript: encoding and decoding the order and the array, and keeping the
order through `snapshotState`/`restoreState` so a re-theme mid-run redraws the
same heap in the same order.

The contract, in `client/src/visualiser-src/heap-visualiser/util/`:

- `heapState.ts`:
  - `HEAP_CAPACITY = 15`, the same as the engine's `DEFAULT_CAPACITY`.
  - `type HeapState = { order: HeapOrder; items: number[] }`, the whole heap.
    It's what `GraphicalHeap.snapshotState()` will return in 2c.
  - `isHeap(order, items)`: true when no key is better than its parent, using
    the engine's rule. "Better" means strictly greater for max and strictly
    smaller for min, so equal keys are fine.
  - `readHeapState(state: unknown): HeapState | undefined`: what
    `restoreState` will use. It returns a fresh copy for an object with
    `order` `'min'` or `'max'` and `items` an array of at most 15 integers
    from 0 to 99 that is a heap of that order. Anything else gives
    `undefined`.
- `shareEncoding.ts`:
  - `encodeHeapShare(state)`: the order, then a dash, then each key as two
    digits in array order, for example `max-340712`. An empty heap is the order
    alone (`max`, `min`). It throws for more than 15 keys, a key outside 0 to
    99, or items that aren't a heap of the order, since none of these can come
    from the visualiser.
  - `type ParsedHeapShare = { kind: 'heap'; state: HeapState } | { kind: 'keys'; order: HeapOrder; keys: number[] }`.
    `'heap'` loads as it stands. `'keys'` loads by inserting the keys in order
    into an empty heap of that order.
  - `decodeHeapShare(segment: string | undefined): ParsedHeapShare | undefined`:
    - `max` or `min` alone gives an empty `'heap'`.
    - `max-` or `min-` followed by 1 to 15 two-digit keys gives `'heap'` when
      the keys are a heap of that order, and `'keys'` with that order when they
      aren't.
    - 1 to 15 two-digit keys with no prefix (`120734`) give `'keys'` with order
      max.
    - The prefix isn't case-sensitive (`MAX-12`), like the hash table's `S`.
    - Anything else gives `undefined`: a missing or empty segment, an unknown
      prefix, an odd number of digits, a character that isn't a digit, a dash
      with no keys (`max-`), or more than 15 keys.
- **Re-theming.** The session already rebuilds a run from the state it started
  on (hash table step 2a), so the heap needs no new session code. The tests
  check, with a stand-in heap structure that keeps a `HeapState`, that
  re-theming while idle and mid-run keeps the order and items for both orders,
  including in the middle of a switch of order.

**You'll know it's done when** Vitest covers round trips, malformed links and
re-theming with each order.

### 2b. Tree and array renderer

`HeapCanvas.ts` draws the complete tree with the array strip under it, from
one array, using only `canvasTheme` tokens. Each array cell is labelled with
its index, and the tree node and array cell for one index can be highlighted
together in one colour. A swap animates both pairs at once. It also computes
`stepBounds` and `stepFocus` so `Stage` frames both views.

All files live under `client/src/visualiser-src/heap-visualiser/` and stay
within the line limits (source at most 300 lines, tests at most 500 lines).
Styling uses only `canvasTheme` tokens (`nodeFill`, `ink`, `accent`, `compare`,
`pointer`, `danger`, `onAccent`, `fontFamily`), with no hardcoded hex colours.

The contract:

- `util/layout.ts` (pure geometry and `Stage` framing):
  - Constants:
    - `NODE_DIAMETER = nodeDiameter` (`50`, from `@/visualiser-src/common/constants`)
    - `NODE_RADIUS = actualNodeDiameter / 2` (`26`, from `@/visualiser-src/common/constants`)
    - `LEAF_STEP_X = 64` (level-3 leaf centre spacing: 12px gap between 52px outer node diameters)
    - `LEVEL_GAP_Y = 76` (vertical distance between tree levels)
    - `TREE_TOP_Y = 42` (root node centre `y`)
    - `TREE_ARRAY_GAP = 96` (vertical gap from bottom of deepest tree level to top of array cells, giving clearance for two stacked upper swap lanes above the array row with 4 px between lanes and above stationary cells while leaving the index labels below the array untouched)
    - `CELL_SIZE = 38`, `CELL_GAP = 4`, `CELL_PITCH = CELL_SIZE + CELL_GAP` (`42`)
    - `INDEX_OFFSET_Y = 16` (from bottom of array cell to centre of index label)
    - `INDEX_FONT_SIZE = 13`, `NODE_VALUE_FONT_SIZE = 20`, `CELL_VALUE_FONT_SIZE = 17`
    - `FADE_MS = 350`, `SWAP_MS = 550`
    - `TREE_SWAP_ARC = 30` (perpendicular arc amplitude in SVG units for tree nodes during a swap; midpoint separation is `2 * TREE_SWAP_ARC = 60` px, clearing `2 * NODE_RADIUS = 52` px)
    - `ARRAY_SWAP_LANE = 44` (`CELL_SIZE + 6`: vertical lane step above the array row for moving array cells; lower index travels in the inner upper lane `y - ARRAY_SWAP_LANE`, higher index travels in the outer upper lane `y - 2 * ARRAY_SWAP_LANE`, keeping both clear of stationary cells, the tree above, and the index labels below)
    - `ARRAY_LIFT_FRACTION = 0.25` (first 25% lifts out of the slot, middle `0.25..0.75` glides horizontally in the lane, final 25% lands in the destination slot, using smoothstep `u * u * (3 - 2 * u)` on each phase)
    - `CENTER_X = 340` (keeps every coordinate for 1 to 15 keys positive)
    - `PADDING = 14` (padding added on all sides by `stepBounds` and `stepFocus`)
  - Types: `Point { x: number; y: number }`, `EdgeLine { x1: number; y1: number; x2: number; y2: number }`.
  - `parentIndex(index)`: `Math.floor((index - 1) / 2)`.
  - `depthOf(index)`: `Math.floor(Math.log2(index + 1))` (0 for root, 3 for indices 7..14).
  - `treeNodeCenter(index)`: 4-level complete binary tree coordinates for integer `0 <= index < HEAP_CAPACITY` (throws `RangeError` otherwise):
    - `depth = depthOf(index)`, `offset = index - ((1 << depth) - 1)`, `count = 1 << depth`, `step = LEAF_STEP_X * (1 << (3 - depth))`.
    - `x = CENTER_X + (offset - (count - 1) / 2) * step`, `y = TREE_TOP_Y + depth * LEVEL_GAP_Y`.
    - Every parent sits halfway between its left and right child slots, and sibling nodes never overlap.
  - `treeEdgeCoords(childIndex)`: straight line from `treeNodeCenter(parentIndex(childIndex))` to `treeNodeCenter(childIndex)`, trimmed by `NODE_RADIUS` at both ends so the line meets each node's circumference. Throws `RangeError` if `childIndex` is not an integer in `1..HEAP_CAPACITY - 1`.
  - `arrayTopY(slotCount)`: for integer `slotCount` in `1..HEAP_CAPACITY` (throws `RangeError` otherwise), `TREE_TOP_Y + depthOf(slotCount - 1) * LEVEL_GAP_Y + NODE_RADIUS + TREE_ARRAY_GAP`.
  - `arrayCellPos(index, slotCount)`: top-left `{ x, y }` of cell `index` in a horizontally centred strip of `slotCount` cells around `CENTER_X` (`stripWidth = slotCount * CELL_SIZE + (slotCount - 1) * CELL_GAP`, `left = CENTER_X - stripWidth / 2`, `x = left + index * CELL_PITCH`, `y = arrayTopY(slotCount)`). Throws `RangeError` for invalid `slotCount` (`1..HEAP_CAPACITY`) or `index` (`0..slotCount - 1`).
  - `arrayCellCenter(index, slotCount)`: `{ x: pos.x + CELL_SIZE / 2, y: pos.y + CELL_SIZE / 2 }`.
  - `arrayIndexLabelPos(index, slotCount)`: `{ x: pos.x + CELL_SIZE / 2, y: pos.y + CELL_SIZE + INDEX_OFFSET_Y }`.
  - `stepBounds(count)`: returns `null` when `count === 0` (throws `RangeError` if `count` is not an integer in `0..HEAP_CAPACITY`). For `1..HEAP_CAPACITY`, returns the smallest `DrawingBounds` enclosing every tree circle (`± NODE_RADIUS`), every array cell, and every index label down to `arrayTopY(count) + CELL_SIZE + INDEX_OFFSET_Y + INDEX_FONT_SIZE / 2`, padded by `PADDING` on all sides.
  - `stepFocus(count, indices)`: validates `count` is an integer in `0..HEAP_CAPACITY` and every entry of `indices` (including holes in sparse arrays) is an integer in `0..count - 1` (throwing `RangeError` otherwise). Returns `null` when `count === 0`, `stepBounds(count)` when `indices` is empty, and otherwise the `PADDING`-padded smallest `DrawingBounds` enclosing both the tree circle (`± NODE_RADIUS`) and the array cell plus index label for each index in `indices`.
- `data-structure/HeapCanvas.ts` (SVG renderer and animation primitives):
  - Re-exports `stepBounds` and `stepFocus` from `../util/layout`.
  - Types: `HeapHighlightTone = 'accent' | 'compare' | 'pointer' | 'danger'`, `HeapItemView { key, nodeGroup, nodeCircle, nodeText, cellGroup, cellRect, cellText }`, `HeapView { readonly slotCount: number; items: HeapItemView[] }`.
  - Draws into `getCanvasTarget().canvas` after `canvas.clear()` in layer order (back to front):
    1. `<g data-heap-edges="">` with `<line data-heap-edge="${i}">` for `1 <= i < items.length` using `treeEdgeCoords(i)`, `stroke: canvasTheme.ink`, `stroke-width: 2.5`, `stroke-linecap: 'round'`.
    2. `<g data-heap-nodes="">` with `<g data-heap-node="" data-heap-key="${key}">` per item, holding `<circle data-heap-node-shape="">` at `treeNodeCenter(i)` (diameter `NODE_DIAMETER`, `fill: canvasTheme.nodeFill`, `stroke: canvasTheme.ink`, `stroke-width: 2`) and `<text data-heap-node-value="">` (`.plain(String(key)).attr({ x, y, 'text-anchor': 'middle', 'dominant-baseline': 'middle' })`, font `{ family: canvasTheme.fontFamily, size: NODE_VALUE_FONT_SIZE }`, `fill: canvasTheme.ink`). No index labels on tree nodes.
    3. `<g data-heap-array="">` holding `<g data-heap-indices="">` with `<text data-heap-index="${i}">` at `arrayIndexLabelPos(i, slotCount)` (`size: INDEX_FONT_SIZE`, `fill: canvasTheme.ink`) and `<g data-heap-cells="">` with `<g data-heap-cell="" data-heap-key="${key}">` per item, holding `<rect data-heap-cell-shape="">` at `arrayCellPos(i, slotCount)` (`width: CELL_SIZE`, `height: CELL_SIZE`, `rx: 5`, `ry: 5`, `fill: canvasTheme.nodeFill`, `stroke: canvasTheme.ink`, `stroke-width: 2`) and `<text data-heap-cell-value="">` at `arrayCellCenter(i, slotCount)` (`size: CELL_VALUE_FONT_SIZE`, `fill: canvasTheme.ink`).
  - `drawHeap(items)`: clears the canvas and draws `items` (`0..HEAP_CAPACITY`, throwing `RangeError` for length > `HEAP_CAPACITY` or a sparse array with holes). For `[]`, clears the canvas and returns `{ slotCount: 0, items: [] }`.
  - `highlightIndex(view, index, tone, durationMs = FADE_MS)`: throws `RangeError` if `index` is not an integer in `0..view.items.length - 1`. Tracks each `HeapItemView`'s previous tone (starting at `null`, keyed by `HeapItemView` via a `WeakMap` so tones stay with items across swaps). Returns 4 `Runner`s (`nodeCircle`, `nodeText`, `cellRect`, `cellText`), each lasting `durationMs` and driven by `.animate(durationMs).during((pos) => ...)`: when `pos === 0`, applies the item's previous theme colour pair; when `pos > 0`, applies the target theme colour pair (`tone !== null` sets shape `{ fill: canvasTheme[tone], stroke: canvasTheme[tone] }` and text `{ fill: canvasTheme.onAccent }`; `tone === null` sets shape `{ fill: canvasTheme.nodeFill, stroke: canvasTheme.ink }` and text `{ fill: canvasTheme.ink }`). Shape and text switch together without low-contrast mid-tone interpolation and rewind cleanly on `seekTime(0)` and `stepBackwards()`.
  - `swapIndices(view, a, b, durationMs = SWAP_MS)`: throws `RangeError` if `a` or `b` is not an integer in `0..view.items.length - 1`. If `a === b`, returns `[]`. Otherwise swaps `view.items[a]` and `view.items[b]` in `view.items` and returns 8 `Runner`s (4 per item: `nodeCircle`, `nodeText`, `cellRect`, `cellText`), each lasting `durationMs` and driven by `.animate(durationMs).during((pos) => ...)` using canonical order `lo = Math.min(a, b)`, `hi = Math.max(a, b)`:
    - Tree nodes: computed by `treeSwapPoint(lo, hi, startsAtLo, pos)` in `util/layout.ts`, easing `pos` with `t = smoothstep(pos)` (`pos * pos * (3 - 2 * pos)`) before evaluating the curve so both nodes start and land at zero velocity. For bottom-level parent-child swaps (`depthOf(hi) === 3 && parentIndex(hi) === lo`, i.e., `lo` in `3..6` and `hi` in `7..14`), let `from = treeNodeCenter(lo)`, `to = treeNodeCenter(hi)`, and `side = to.x < from.x ? -1 : 1`; the item moving `lo -> hi` evaluates at parameter `t` the quadratic Bezier from `from` via `(from.x + side * 64, from.y - 84)` to `to`, and the item moving `hi -> lo` evaluates at parameter `t` the quadratic Bezier from `to` via `(from.x - side * 36, from.y - 36)` to `from`, keeping both moving nodes more than `2 * NODE_RADIUS` (52 px) apart and clear of every stationary node `0..14` inside `stepBounds`. For all other swaps, let `(dx, dy) = (to.x - from.x, to.y - from.y)`, `len = Math.hypot(dx, dy)`, unit normal `(nx, ny) = (-dy / len, dx / len)`, and `arc = TREE_SWAP_ARC * Math.sin(Math.PI * t)`; the item moving `lo -> hi` sits at `(from.x + dx * t + nx * arc, from.y + dy * t + ny * arc)`, and the item moving `hi -> lo` sits at `(to.x - dx * t - nx * arc, to.y - dy * t - ny * arc)`. Both `nodeCircle` (`cx`, `cy`) and `nodeText` (`x`, `y`) use that point, and while `0 < pos < 1`, the moving `nodeGroup` is raised to the front of `[data-heap-nodes]` (when `item.nodeGroup.node.nextSibling !== null`).
    - Array cells: 3-phase lift, glide, and land with smoothstep `s(u) = u * u * (3 - 2 * u)`, `lane = -ARRAY_SWAP_LANE` for the item starting at `lo`, and `lane = -2 * ARRAY_SWAP_LANE` for the item starting at `hi`: for `pos <= ARRAY_LIFT_FRACTION`, `x = fromX` and `y = baseY + lane * s(pos / ARRAY_LIFT_FRACTION)`; for `ARRAY_LIFT_FRACTION < pos < 1 - ARRAY_LIFT_FRACTION`, `x = fromX + (toX - fromX) * s((pos - ARRAY_LIFT_FRACTION) / (1 - 2 * ARRAY_LIFT_FRACTION))` and `y = baseY + lane`; for `pos >= 1 - ARRAY_LIFT_FRACTION`, `x = toX` and `y = baseY + lane * (1 - s((pos - (1 - ARRAY_LIFT_FRACTION)) / ARRAY_LIFT_FRACTION))`. `cellRect` sets `{ x, y }` and `cellText` sets `{ x: x + CELL_SIZE / 2, y: y + CELL_SIZE / 2 }`.

**You'll know it's done when** screenshots of 1, 7 and 15 keys, in both
themes and at both widths, have been looked at and shown to you.

### 2c. Step player and `GraphicalHeap`

All Step 2c source files live under `client/src/visualiser-src/heap-visualiser/`
(within 300 lines per source file and 500 lines per test file) and use only
`canvasTheme` tokens, with no hardcoded hex colours.

The contract:

- `util/layout.ts` additions (`treeSwapPoint` and obstacle-free `MoveLastToRoot` tree path and bounds):
  - `treeSwapPoint(lo, hi, startsAtLo, pos)`: throws `RangeError` if `lo` or `hi` is not an integer in `0..HEAP_CAPACITY - 1` or if `lo === hi` (`lo < hi` enforced via `assertIntegerIn`). Evaluates at `t = smoothstep(pos)` (`pos * pos * (3 - 2 * pos)`) using the quadratic Bezier curve described under `swapIndices` for bottom-level parent-child swaps (`depthOf(hi) === 3 && parentIndex(hi) === lo`) and the `TREE_SWAP_ARC = 30` perpendicular sine arc for all other pairs, so both nodes start and land at zero velocity along the clearance-preserving curves.
  - `moveLastTreePoint(from, pos)`: throws `RangeError` if `from` is not an integer
    in `1..HEAP_CAPACITY - 1`. Smoothstep `s(u) = u * u * (3 - 2 * u)`. Moves a
    tree node from `treeNodeCenter(from)` (`pos = 0`) to `treeNodeCenter(0)`
    (`pos = 1`) clearing all stationary nodes `1..from - 1` by more than
    `2 * NODE_RADIUS` (52 px):
    - `from` in `{1, 2, 4, 5}`: smoothstep straight line from
      `treeNodeCenter(from)` to `treeNodeCenter(0)`.
    - `from === 3` or `7 <= from <= 10`: two-phase smoothstep; for
      `pos <= 0.45`, slides horizontally along `y = fromPos.y` to `CENTER_X`; for
      `pos > 0.45`, rises vertically along `CENTER_X` to `TREE_TOP_Y`.
    - `from === 6` or `11 <= from <= 14`: let `rightX = from === 6 ? 575 : 610`.
      For `pos <= 0.3`, slides horizontally along `y = fromPos.y` to `rightX`;
      for `pos > 0.3`, follows the smoothstep quadratic Bezier from
      `(rightX, fromPos.y)` via `(rightX, TREE_TOP_Y)` to `(CENTER_X, TREE_TOP_Y)`.
  - `moveLastBounds(from)`: throws `RangeError` if `from` is not an integer in
    `1..HEAP_CAPACITY - 1`. Returns `stepBounds(from + 1)` expanded on the right
    when needed so `x + width >= rightX + NODE_RADIUS + PADDING` for `from === 6`
    (`575`) or `11 <= from <= 14` (`610`).
- `util/codeSnippets.ts`:
  - `insertCodeSnippet(order: HeapOrder): string`: 16-line C function using 0-indexed array slots
    `void insert(Heap *h, int key)` using `>` for `'max'` and `<` for `'min'`:
    line 1 `void insert(Heap *h, int key) {`, 2 `    if (h->size == CAPACITY) {`,
    3 `        return;`, 4 `    }`, 5 `    int i = h->size++;`,
    6 `    h->a[i] = key;`, 7 `    while (i > 0) {`, 8 `        int p = (i - 1) / 2;`,
    9 `        if (h->a[i] > h->a[p]) {` (or `<`),
    10 `            swap(&h->a[i], &h->a[p]);`, 11 `            i = p;`,
    12 `        } else {`, 13 `            break;`, 14 `        }`, 15 `    }`,
    16 `}`.
  - `popCodeSnippet(order: HeapOrder): string`: 26-line C function using 0-indexed array slots
    `int pop(Heap *h)` using `>` for `'max'` and `<` for `'min'` on both child
    selection (line 15) and parent comparison (line 18), choosing left on tie:
    line 1 `int pop(Heap *h) {`, 2 `    if (h->size == 0) {`,
    3 `        return -1;`, 4 `    }`, 5 `    int root = h->a[0];`,
    6 `    h->size--;`, 7 `    if (h->size == 0) {`, 8 `        return root;`,
    9 `    }`, 10 `    h->a[0] = h->a[h->size];`, 11 `    int i = 0;`,
    12 `    while (2 * i + 1 < h->size) {`, 13 `        int best = 2 * i + 1;`,
    14 `        int right = best + 1;`,
    15 `        if (right < h->size && h->a[right] > h->a[best]) {` (or `<`),
    16 `            best = right;`, 17 `        }`,
    18 `        if (h->a[best] > h->a[i]) {` (or `<`),
    19 `            swap(&h->a[i], &h->a[best]);`, 20 `            i = best;`,
    21 `        } else {`, 22 `            break;`, 23 `        }`, 24 `    }`,
    25 `    return root;`, 26 `}`.
  - `rebuildCodeSnippet(order: HeapOrder): string`: 21-line C function using 0-indexed array slots
    `void rebuild(Heap *h)` that saves `h->a` into `old[CAPACITY]` before resetting `h->size = 0` and uses `>` for `'max'` and `<` for `'min'`:
    line 1 `void rebuild(Heap *h) {`, 2 `    int n = h->size;`,
    3 `    int old[CAPACITY];`, 4 `    for (int k = 0; k < n; k++) {`,
    5 `        old[k] = h->a[k];`, 6 `    }`,
    7 `    h->size = 0;`, 8 `    for (int k = 0; k < n; k++) {`,
    9 `        int i = h->size++;`, 10 `        h->a[i] = old[k];`,
    11 `        while (i > 0) {`, 12 `            int p = (i - 1) / 2;`,
    13 `            if (h->a[i] > h->a[p]) {` (or `<`),
    14 `                swap(&h->a[i], &h->a[p]);`, 15 `                i = p;`,
    16 `            } else {`, 17 `                break;`, 18 `            }`, 19 `        }`,
    20 `    }`, 21 `}`.
- `util/stepLines.ts`:
  - `snippetFor(kind: HeapOp['kind'], order: HeapOrder): string`: returns
    `insertCodeSnippet`, `popCodeSnippet`, or `rebuildCodeSnippet`.
  - `lineForStep(kind: HeapOp['kind'], step: HeapStep, lastCompareSwapped: boolean | null): number`:
    maps each `HeapStep` to its 1-indexed C line (`insert`: `heapFull` 3,
    `append` 6, `compareParent` 9, `swap` 10, `settled` 13 when
    `lastCompareSwapped === false` else 16; `pop`: `empty` 3, `takeRoot` 5,
    `poppedLast` 8, `moveLastToRoot` 10, `compareChildren` 18, `swap` 19,
    `settled` 25; `rebuild`: `startRebuild` 7, `append` 10, `compareParent` 13,
    `swap` 14, `reinserted` 17 when `lastCompareSwapped === false` else 20,
    `rebuilt` 21).
- `util/generateKeys.ts`:
  - `INITIAL_HEAP_SIZE = 7`
  - `generateHeapKeys(count = INITIAL_HEAP_SIZE): number[]`: returns `count`
    distinct random integers in `0..99`.
- `data-structure/HeapCanvas.ts` & `data-structure/heapCanvasOps.ts`:
  - `HeapCanvas.ts` keeps all Step 2b exports unchanged, and exports `HeapScene`
    (extending `HeapView` with mutable `slotCount`, `canvas`, `rootGroup`,
    `edgesGroup`, `nodesGroup`, `indicesGroup`, `cellsGroup`, `edgeLines`,
    `indexLabels`), `createHeapScene(items)`, `drawNode`, `drawCell`, and
    `centredText`. `drawHeap` delegates to `createHeapScene`.
  - `heapCanvasOps.ts` provides rewindable `.during()`-based structural runners
    on `HeapScene`:
    - `appendToHeap(scene, key, durationMs = FADE_MS)`: creates the new item and
      edge/index label at `opacity: 0`. Over `0..0.5`, smoothly shifts existing
      cells and index labels from `slotCount` to `slotCount + 1` (both `x` and
      `y` when crossing a tree level); over `0.5..1`, fades in the new node,
      edge, cell, and index label with `smoothstep` (`opacity: 0 -> 1`). Updates
      `scene.items` and `scene.slotCount`.
    - `removeOnlyKey(scene, durationMs = FADE_MS)`: fades out root node/cell
      and index label 0 with `smoothstep` (`opacity: 1 -> 0`) and empties
      `scene.items` / `scene.slotCount = 0`.
    - `moveLastToRoot(scene, from, durationMs = SWAP_MS)`: fades out old root
      node/cell with `smoothstep` over `0..ARRAY_LIFT_FRACTION`, fades edge
      `from` and index label `from` with `smoothstep` (`1 -> 0`), moves node
      `from` along `moveLastTreePoint(from, pos)` (raising its `nodeGroup` to
      the front while `0 < pos < 1`), shifts stationary cells `1..from - 1` and
      index labels `0..from - 1` along `rowY(pos)` from `from + 1` to `from`,
      and moves cell `from` to slot `0` above `rowY(pos)` via
      `-ARRAY_SWAP_LANE` using the 3-phase smoothstep lift/glide/land curve.
      Updates `scene.items` (`[last, ...items.slice(1, from)]`) and
      `scene.slotCount = from`.
    - `clearForRebuild(scene, durationMs = FADE_MS)`: fades the current
      `scene.rootGroup` to `opacity: 0` with `smoothstep` (or returns a pacing
      runner if empty) and installs fresh empty layer groups at `opacity: 0`
      when `pos === 0` and `1` when `pos > 0`, resetting `scene.slotCount = 0`
      and `scene.items = []`.
    - `paceStep(scene, durationMs = FADE_MS)`: pacing runner on `scene.canvas`
      for terminal steps with no motion (`empty`, `heapFull`, `rebuilt`).
- `animation-producer/HeapAnimationProducer.ts`:
  - Extends `AnimationProducer`, taking `(scene: HeapScene, order: HeapOrder, op: HeapOp)`,
    rendering `snippetFor(op.kind, order)`.
  - Exposes `counter` (`comparisons`), `stepCounters` (`{ comparisons, swaps }`),
    `stepBounds`, and `stepFocus`.
  - `playSteps(steps)`: adds one timestamped sequence per `HeapStep`,
    highlighting the C line for each step, tracking lit `HeapItemView`s so
    highlights restore cleanly via `highlightIndex` without leaking, animating
    comparisons (`accent` vs `compare`, plus `pointer` on the unchosen sibling in
    `compareChildren`), `swap` (`swapIndices`, keeping only `[step.parent, step.child]`
    lit in `accent` and `compare` and restoring any `pointer` sibling to rest),
    `append` (`'accent'`), `takeRoot` (`0` in `'danger'`), `moveLastToRoot`,
    `poppedLast`, `settled`/`reinserted` (clearing highlights to resting),
    `startRebuild`, and terminal no-motion steps.
- `data-structure/GraphicalHeap.ts`:
  - Extends `GraphicalDataStructure` with `documentation` (`insert` `['value']`,
    `pop` `[]`, `switchToMin` `[]` `menu: 'hidden'`, `switchToMax` `[]`
    `menu: 'hidden'`).
  - Starts as an empty max-heap drawn on canvas.
  - Exposes `order`, `data` (fresh copy), `load(values)` (validates every key
    with `isHeapKey` and rejects sparse arrays with `RangeError` before mutating
    or drawing, then inserts in order into an empty max-heap via `runHeapStepLog`
    and draws), `loadKeys(order, keys)` (same `isHeapKey` / hole validation
    before mutating or drawing), `loadState(state)` (validates with `readHeapState`
    and draws), `generate()` (`INITIAL_HEAP_SIZE = 7` distinct random keys in
    max-heap), `snapshotState(): HeapState`, `restoreState(state)` (restores
    `HeapState` when valid, or `load` for `number[]`), `insert(value)` (validates
    `value` with `isHeapKey`, throwing `RangeError` without mutating or drawing
    when invalid), `pop()`, `rebuild(order)` (no-op empty producer with zero
    runners that preserves the live canvas scene untouched without calling
    `canvas.clear()` when `order === this._order`; otherwise runs `runHeapStepLog`
    `{ kind: 'rebuild' }` and animates), `switchToMin()`, and `switchToMax()`.

**You'll know it's done when** Vitest tests driving `VisualiserController`
with the real `challenges.wasm` pass for insert, pop and rebuild in both
orders, including code-line highlights, stepping forward and back, a full
heap, an empty heap, a 7-key starting heap and a re-theme mid-run. A
screen recording of insert, pop and a rebuild has been shown to you.

### 2d. Tidy

Same rules as 1c, over checkpoint 2's files.

---

## Checkpoint 3, step by step

```
3a. e2e spec ──► 3b. App wiring ──► 3c. Visual & phone pass ──► 3d. Tidy
```

This checkpoint starts once hash table 3b is on `hash-table` and has been
merged into `heap`. Its open questions get asked before 3a, once checkpoint 2
has shown what the heap looks like.

### 3a. e2e spec

`e2e/tests/heap.spec.ts`, written by a separate test writer against
`e2e/support/visualiser-page.ts`. It should cover reaching the heap from
navigation and from the landing page's structure picker, the 7-key max-heap it
opens with, insert and pop in both orders, switching order with the header
toggle (which rebuilds the same keys), a full heap and an empty heap, playback
controls with the code panel, switching theme mid-run with no console errors,
and share links that keep the order.

**You'll know it's done when** the tests run and fail only because
`/visualiser/heaps` isn't wired yet.

### 3b. App wiring

- `DataStructure.HEAPS` in `typedefs.ts`, `GraphicalHeap` in the factory, and
  a `heaps` topic in `topics.ts`, marked as WASM-backed the way hash table 3b
  marks its topic.
- A min | max toggle in the visualiser header (`VisualiserHeader.tsx`),
  shown only for the heap. Changing it runs the rebuild.
- The share link, with the order prefix.
- A small tree-and-array drawing for the heap in the landing page's structure
  picker (`ui/StructureArt.tsx`), like the four existing entries.

**You'll know it's done when** `pnpm run e2e -g "heap"` passes.

### 3c. Visual and phone pass

Screenshots of `/visualiser/heaps` on desktop and a `390px` phone, in light
and dark, with a heap of 15 keys mid-swap. Fix whatever they show.

### 3d. Tidy

Same rules as 1c, over checkpoint 3's files.

---

## Tidy checkpoint

```
Ta. Structure ──► Tb. Comments ──► Tc. Tests ──► Td. Checks ──► Into dev
```

The scope is every file the heap added or changed. The repo already checks
file sizes (`scripts/check-file-sizes.mjs`) and several of the lint rules the
debugger rewrite's tidy added, so Td may have nothing to add. Agree the scope
and rules before Ta, and record any new check here.

## Goal: into dev

1. Once `hash-table` has merged into `dev`, merge `dev` into `heap`.
2. Run every check: `cargo fmt --check`, `cargo clippy` and `cargo test` in
   `game-server/`, `pnpm run wasm`, `pnpm run tsc`, `pnpm run lint`,
   `pnpm test` and `pnpm run build` in `client/`, and `pnpm run e2e:typecheck`
   and `pnpm run e2e`.
3. Add the heap to the visualiser track in `docs/roadmap.md`.
4. Open the PR from `heap` into `dev`, and merge it only on your go-ahead.

## Follow-ups

- **Build heap (bottom-up heapify).** Needed by the "Heavy heapify", "Insert vs
  heapify" and "Upset: inserting beats heapify" templates in
  `docs/puzzle-ideas.md`. It's a new `HeapOp` and reuses the sift-down steps.
- **Heapsort.** Build heap, then pop into the sorted tail of the array. The
  array view needs a sorted region. The "Heapsort" template needs it.
- **Changing a key's priority.** Increase or decrease a key and sift. Dijkstra
  needs it.
- **Daily templates.** Leave them until the daily game branches settle. The
  Rust `heap::run` from checkpoint 1 can score them directly.
- **Binary heap compared with a Fibonacci heap** (stage 2, step 9 in
  `docs/roadmap.md`).
