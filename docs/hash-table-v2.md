# Hash table visualiser (v2)

v1 shipped one collision strategy: linear probing with
tombstones, in 11 buckets. v2 adds three more, so the same keys can be watched
landing in different places:

- **Separate chaining:** each bucket holds a linked list of the keys that hash
  to it.
- **Quadratic probing:** probe `h(k) + i²`.
- **Double hashing:** probe `h(k) + i · h₂(k)`.

A picker on the one `/visualiser/hash-tables` page switches between the four.
Switching re-inserts the table's keys under the new strategy, animated, and the
choice is kept in share links.

Comparing how strategies cluster is the core hashing lesson for COMP2521 and
for interview revision, and quadratic probing is needed by the "Linear vs
quadratic" daily puzzle idea.

Everything is built from the other visualisers' parts, as
`.claude/rules/visualisers.md` requires. Chains are the linked list
visualiser's nodes, arrows and `curr` marker. The probing strategies keep v1's
buckets and pointer, which are sorting's.

None of the decisions below are final. Change this document when they change.

## Branches

- `hash-table-v2` is the parent branch, created from `dev`. Every step's PR
  targets it.
- Merge `dev` into `hash-table-v2` regularly so the final merge stays small.
- `hash-table-v2` merges into `dev` once the goal is reached.
- Pushes to `hash-table-v2` don't deploy. `pre-merge` and `e2e` run on PRs into
  it as usual.

### Staying clear of the heap

The heap (`docs/heap.md`, on the `heap` branch) is being built at the same
time and is about to start its checkpoint 3, which wires it into the app.
Checkpoints 1 and 2 here touch only hash-table files, the linked list's parts
(the small changes listed under step 1b) and one wire variant per strategy in
`step_log_wire.rs`. The heap touches none of the linked list's files.

The strategy picker is the one shared piece. The heap built it in its
checkpoint 3 (#138, #140), but `heap` merges into `dev` after `hash-table`, so
step 3b copies the heap's picker files exactly as they are on `heap` (agreed
10 December 2026). Identical files merge cleanly when the heap reaches `dev`.

## How progress is measured

`.claude/rules/testing.md` applies throughout. Tests come first, written by a
different agent from the one writing the code.

| Layer | Runner | What it checks |
|---|---|---|
| Rust strategies and step logs | `cargo test` (`game-server/crumbs`) | Each strategy's probe sequence or chain walk, set semantics, full tables, the exact step sequence |
| WASM boundary | Vitest (`client/src/Services/crumbs/`) | The real `crumbs.wasm` `step_log` export for each new `algorithm` tag |
| Step player | Vitest (`hash-table-visualiser/`) | Timestamps, code lines, stepping back and forward, re-theming and share links for each strategy |
| Browser behaviour | Playwright (`e2e/tests/hash-table.spec.ts`, `hash-table-chaining.spec.ts`, `hash-table-probing.spec.ts`) | The v2 behaviours below |
| Looks | Screenshots and a video (desktop and `390px` phone, light and dark) | Next to an existing visualiser at the same speed, as the rule asks |

The v2 behaviours, each covered by an e2e test once its checkpoint is built.
Every run ends with a count such as `9/15 v2 behaviours working`.

| # | Behaviour | Checkpoint |
|---|---|---|
| 1 | Chaining: insert appends the key to the end of its bucket's chain | 1 |
| 2 | Chaining: inserting a key already in the chain changes nothing | 1 |
| 3 | Chaining: search walks the chain with `curr` and finds the key, or reaches the end | 1 |
| 4 | Chaining: delete unlinks the key's node, and the chain closes up | 1 |
| 5 | Chaining: a share link opens the same chains | 1 |
| 6 | Quadratic: insert probes `h, h+1, h+4, h+9, …` around the table | 2 |
| 7 | Quadratic: an insert can report "Table full" while empty buckets remain | 2 |
| 8 | Double hashing: insert probes in steps of `h₂(k)` | 2 |
| 9 | Quadratic and double hashing: search and delete step past tombstones, as linear does | 2 |
| 10 | Quadratic and double hashing: share links open the same table | 2 |
| 11 | Links shared before v2 still open as linear probing | 2 |
| 12 | The picker switches strategy and re-inserts the keys, animated | 3 |
| 13 | A share link made after switching opens with that strategy | 3 |
| 14 | Switching theme during a re-insert logs no console errors | 3 |
| 15 | A switch the keys don't fit (quadratic rejects a key, or a chained table holds more than 11) leaves the table and strategy as they were, and the Operations error line, scrolled into view, names the key | 3 |

## Checkpoints

```
Today ──► 1. It chains ──► 2. It probes three ways ──► 3. Pick a strategy ──► Goal: into dev ──► Tidy
           └──────────────── tidy step at the end of each ────────────────┘
```

### 1. It chains

A link such as `/visualiser/hash-tables/c…` opens a table using separate
chaining. Buckets sit in a column and each chain runs right from its bucket, as
a row of the linked list visualiser. Insert, search and delete play step by
step with the C code following along.

This comes first because it carries the most risk: it's the first visualiser
to mix two others' parts (sorting's buckets and the linked list's rows), the
list's parts have to learn to draw at more than one height, and 11 rows have to
fit on a phone with zoom. It also adds the strategy everywhere it's needed
(the wire, share links, code snippets), which checkpoint 2 then reuses.

**Done when:** behaviours 1 to 5 pass. That's 5/15.

**Status:** reached. 1a (#131), 1b (#132), 1c (#137) and 1d (#139) are merged, so 5/15 v2
behaviours are working.

### 2. It probes three ways

Links starting `q…` and `d…` open tables using quadratic probing and double
hashing. They look and move like v1, with their own probe sequences and C code.
Links shared before v2 still open as linear probing.

Mostly a new probe sequence in Rust and new C snippets on top of checkpoint 1's
plumbing, so it's small.

**Done when:** behaviours 6 to 11 pass, as well as 1 to 5. That's 11/15.

**Status:** reached. 2a (#142), 2b (#143) and 2c (#148) are merged, so 11/15 v2
behaviours are working. `dev` is merged into `hash-table-v2` before checkpoint 3.

### 3. Pick a strategy

The page has a picker for the four strategies. Changing it re-inserts the
table's keys under the new strategy, animated, and share links keep the choice.

The picker is the heap's, copied unchanged in step 3b.

**Done when:** all 15 behaviours pass, and the screenshots and video have been
checked side by side with sorting and the linked list.

**Status:** in progress. 3a writes the spec for behaviours 12 to 15; they pass once 3b and 3c land.

### Goal: into dev

`hash-table-v2` merges into `dev` with every check passing, after the tidy
checkpoint.

---

## Decisions

Agreed on 1 December 2026.

- **Strategies plus a picker for v2.** Resizing, map mode (`put` and `get` with
  values), cuckoo hashing, the daily puzzles and renaming `crumbs.wasm` are
  follow-ups.
- **Chaining layout: buckets in a column, chains running right.** Each chain is
  a row of the linked list visualiser, and `curr` sits under the node as it
  does there. The probing strategies keep v1's horizontal strip, so switching to
  or from chaining moves the buckets between a row and a column.
- **One shared picker.** A topic can declare variants, and the visualiser header
  shows a picker for any topic that does. The heap's min | max order uses the
  same picker. It's a feature for every visualiser that has variants, not one
  for the hash table.
- **Quadratic probing makes 11 probes, then reports full.** The probe offsets
  are `i² mod 11` for `i = 0 … 10`, which is `0, 1, 4, 9, 5, 3, 3, 5, 9, 4, 1`:
  only 6 different buckets. The pointer visibly comes back to buckets it has
  seen, and an insert can end with "Table full" while empty buckets remain,
  which shows why quadratic probing needs a load factor under ½.
- **Switching strategy re-inserts the keys, animated.** The keys are re-inserted
  in bucket order (for chaining: bucket by bucket, each chain from its start),
  the way the heap rebuilds when its order changes. Tombstones don't carry
  over.
- **A switch never loses a key.** Some tables can't be rebuilt under another
  strategy. Linear probing stores `0, 11, 22, 33, 44, 55, 66` (all hash to 0),
  but quadratic probing from bucket 0 reaches only 6 buckets, so `66` doesn't
  fit. A chained table can hold more than the 11 keys any probing table holds.
  Rust runs the whole rebuild before anything plays. If a key doesn't fit, the
  table and strategy stay as they were and the picker goes back to the current
  strategy. The Operations panel's error line says which key didn't fit,
  for example "66 doesn't fit under quadratic probing, so the table stays on
  linear probing.", and the page scrolls that line into view, which only
  moves anything on a phone, where it sits about 650px below the picker.
  Agreed 10 December 2026, after comparing mock-ups of this, a rebuild that
  plays and then undoes itself, and greying out options that can't fit.

Defaults chosen without asking, to change if they turn out wrong:

- **Double hashing uses `h₂(k) = 7 − (k % 7)`.** It's never 0, and every step
  from 1 to 10 reaches all 11 buckets because 11 is prime.
- **Chaining appends at the end of the chain.** Set semantics walk the whole
  chain anyway to check the key isn't there, so `curr` is already at the end.
  It also keeps a chain in insertion order.
- **No limit on chain length.** Keys are `0` to `99`, so a chain holds at most
  10 keys (`0, 11, …, 99`). The stage's zoom keeps it in view.
- **Chaining has no tombstones.** Delete unlinks the node.
- **Every strategy keeps v1's narration.** The line under the code panel's
  "Code" heading names the operation ("Insert 23"), as every visualiser does.
  The formula appears in the C code, not in a status line.

---

## Checkpoint 1, step by step

```
1a. Rust chaining ──► 1b. Linked list rows at any height ──► 1c. Chaining drawing & step player ──► 1d. Tidy
```

### 1a. Rust chaining

Chaining gets its own module, `game-server/crumbs/src/hash_chaining.rs`,
next to `hash_table.rs` (which keeps the probing strategies). Like v1 it keeps
no state between calls: the caller passes the chains and one operation, and
gets back the chains after it and the step log.

```rust
pub fn run(capacity: usize, chains: &[Vec<i32>], op: HashOp) -> Result<ChainRunResult, String>

pub struct ChainRunResult {
    pub chains: Vec<Vec<i32>>, // the chains after the operation
    pub steps: Vec<ChainStep>, // everything the operation did, in order
    pub visits: u32,           // how many `Visit` steps `steps` holds
}
```

- `chains[b]` is bucket `b`'s chain, from its first node to its last. `op` is
  v1's `HashOp` (`insert`, `search` or `delete` of one key).
- A key hashes to `key.rem_euclid(capacity)`, as in v1. Negative keys work.
- `run` returns an error when `capacity` is 0 (`capacity must be at least 1`)
  or `chains.len()` differs from `capacity` (`capacity is 11 but 3 chains were
  given`). Like v1, it doesn't check which bucket each stored key is in, or
  look for duplicates.

`ChainStep` is serialised the way `HashStep` is: tagged by `kind`, camelCase
names and fields, unknown fields rejected. Bucket `b`'s nodes are numbered by
`position`, from 0 at the first node.

| Step | Meaning |
|---|---|
| `ComputeHash { key, capacity, index }` | `key` hashed to bucket `index`. Always the first step |
| `Visit { bucket, position, key }` | `curr` reached the node at `position`, which holds `key` |
| `Append { key, bucket, position }` | Insert added `key` at the end of the chain, at `position` (the chain's old length) |
| `AlreadyPresent { key, bucket, position }` | Insert found `key` already at `position`. Nothing changes |
| `Found { key, bucket, position }` | Search found `key` at `position` |
| `NotFound { key, bucket }` | Search or delete reached the end of the chain without finding `key` |
| `Unlink { key, bucket, position }` | Delete removed the node holding `key` at `position` |

Every log is `ComputeHash`, then one `Visit` per node `curr` reaches, from
position 0 and in order, then exactly one of the last five steps. A walk stops
at the node holding the key, so its `Visit` is the last before `AlreadyPresent`,
`Found` or `Unlink`. An insert of a new key and a failed search or delete visit
every node in the chain, so an empty chain has no `Visit` at all.

On the wire, `step_log_wire.rs` gains a second `algorithm` tag:

```json
{"algorithm": "hash-table-chaining", "capacity": 11, "chains": [[], [12, 23], ...],
 "op": {"kind": "insert", "key": 34}}
```

Its reply is `ChainRunResult` as JSON (`{"chains": [...], "steps": [...],
"visits": 2}`), and a bad field is named in the error, as for
`hash-table-linear`. In TypeScript, `client/src/Services/crumbs/` gains the
matching types and `runHashChainingStepLog(request)`, which works like
`runHashTableStepLog`: synchronous, and it throws if `loadCrumbs()` hasn't
resolved.

**You'll know it's done when** `cargo test` and the Vitest boundary tests pass
for insert, search and delete on empty chains, long chains, the first and last
node, and keys already present.

**Done:** merged in #131.

### 1b. Linked list rows at any height

The linked list's nodes, arrows, `curr` marker and motions all assume one list
at a fixed height (`topOffset` in `linked-list-visualiser/util/constants.ts`,
used by `nodePosition` and `pointerPosition` in `LinkedListAnimationProducer`).
Give them a row origin, defaulting to today's, so a chain can be drawn level
with its bucket.

Nothing the linked list visualiser shows changes, and every existing test
passes unchanged. That's the rule's "change the shared part a little".

The interface:

```ts
// linked-list-visualiser/util/constants.ts
/** A list row: everything the default row draws, moved right by x, with the nodes' centres at height y. */
export type ListRow = { x: number; y: number };
export const DEFAULT_LIST_ROW: ListRow = { x: 0, y: topOffset }; // today's row

// LinkedListAnimationProducer (and so every producer that extends it)
public setRow(row: ListRow): void; // until it's called, the row is DEFAULT_LIST_ROW

// GraphicalLinkedListNode
public static from(value: number, row?: ListRow): GraphicalLinkedListNode;
```

On a row at `(x, y)`, everything the producer draws or moves is where it
would be on the default row, moved right by `x` and down by `y − topOffset`:

- node `i`'s centre, from `createNodeAt`, `addNodeAt` and `resetPositioning`,
  including a node inserted mid-list, which first appears below the row;
- the `curr` and `prev` markers, from `initialisePointer` and
  `movePointerToNext`, and the focus they set;
- each node's arrow, straight or curved (`morphNextPointerToArc`), so the
  curved arc's control point moves with the row instead of staying at
  `CURVED_ARC_CONTROL_Y`;
- the head arrow, from `resetPositioning`, `pointHeadToPrependedNode` and
  `pointHeadToNext`;
- the arrow a node is first drawn with by `GraphicalLinkedListNode.from`.

`newHeadPointer` and the debugger's `linkedListRun` stay on the default row,
since only the linked list visualiser uses them.

**You'll know it's done when** the linked list's tests and e2e pass with no
edits, and a new test draws a list at a second height.

**Done:** merged in #132.

### 1c. Chaining drawing and step player

Every element and motion, and where it comes from:

| Element or motion | From |
|---|---|
| Bucket boxes, their index labels and highlights | v1's buckets (`GraphicalSortsElement` boxes and `SortsAnimationProducer.highlightItem`), placed in a column instead of a row |
| The arrow from a bucket to its first node | The linked list's arrow (`getPointerPath` with `pathAttributes` and the `markerLength` marker), starting at the bucket's right edge |
| Chain nodes and their arrows | `GraphicalLinkedListNode.from(key)` |
| `curr` | `drawPointerMarkers()`, then `LinkedListAnimationProducer.initialisePointer` and `movePointerToNext` |
| Found, and not the key | `highlightRightNode` and `highlightNotRightNode` |
| Append | `linkLastToNew` and `createNodeAt` |
| Delete | `LinkedListDeleteAnimationProducer`'s unlink motions (`morphNextPointerToArc`, `deleteNode`, `pointHeadToNext`) |
| Timing | Whatever those parts already do. No new durations |
| Zoom to the chain being walked | `focusOn` and `setTargetBounds`, as the linked list uses them |

Nothing here is drawn new. The v1 probe pointer and wrap arc aren't used,
because chaining goes straight to `h(k)`.

The hash table producer currently extends `SortsAnimationProducer`, and this
step needs the linked list's motions too. The step's plan picks the smallest
way to have both (for example, moving `highlightItem` into a helper both
producers call), under the rule's "when a part doesn't quite fit".

Also: chaining's C snippets for insert, search and delete, written in COMP2521
style, and its share format (prefix `c`, then each bucket's keys).

#### The plan

**Two small changes to shared parts**, under the rule's "change the shared
part a little". Nothing sorting or the linked list shows changes:

- The body of sorting's `highlightItem` moves into an exported function that
  takes the producer, `highlightBoxedItem(producer, item, colour, label?,
  stroke?)`. `SortsAnimationProducer.highlightItem` calls it, and so can a
  producer that extends the linked list's.
- `GraphicalLinkedListNode.newHeadArrow(row)` draws the arrow a list's head
  pointer uses (`pathAttributes`, the `markerLength` marker), hidden, plotted
  where `resetPositioning` puts the head arrow on `row`. `newHeadPointer` keeps
  its `head` label and draws the same arrow.

**The producer.** `ChainingAnimationProducer` extends
`LinkedListDeleteAnimationProducer`, so it has every list motion, and calls
`highlightBoxedItem` for the buckets. It calls `setRow` with the bucket's row
before anything moves. Its step bounds are the whole table; its focus is the
bucket, then whichever node `curr` is on.

**Layout.**

- Bucket `i` is v1's bucket (a `nodeStyle` box `nodeWidth` square, with an
  empty key text so `highlightItem` can colour it), in a column. Its number
  sits to its left in sorting's `textAttributes`, centred on the box.
- Chain `i` is a list row with `x` set so the row's head is the bucket
  (`x = bucket centre − actualNodeDiameter / 2`) and `y` the bucket's centre.
  The bucket arrow then leaves the bucket's right edge, and node `p` sits
  `(p + 1) · nodePathWidth` right of the bucket's centre.
- Rows are far enough apart that the active row's `curr` and `prev` markers
  and its delete arc never overlap another row's bucket or nodes.
- Markup for tests: bucket groups keep v1's `data-hash-slot`, `data-hash-box`
  and `data-hash-index`. A chain node's circle has
  `data-hash-chain-node="<bucket>"` and its key text
  `data-hash-chain-key="<bucket>"`. Node arrows have
  `data-hash-chain-arrow="<bucket>"` and bucket arrows
  `data-hash-bucket-arrow="<bucket>"`. A drawn thing counts as shown when its
  opacity is above 0.

**Code.** Line numbers are the 1-indexed lines the step highlights.

```c
void insert(HashTable ht, int key) {
    int i = key % ht->size;
    struct node *curr = ht->chains[i];
    struct node *last = NULL;
    while (curr != NULL) {
        if (curr->key == key) {
            return;
        }
        last = curr;
        curr = curr->next;
    }
    struct node *new = newNode(key);
    if (last == NULL) {
        ht->chains[i] = new;
    } else {
        last->next = new;
    }
}
```

```c
bool search(HashTable ht, int key) {
    int i = key % ht->size;
    struct node *curr = ht->chains[i];
    while (curr != NULL) {
        if (curr->key == key) {
            return true;
        }
        curr = curr->next;
    }
    return false;
}
```

```c
void delete(HashTable ht, int key) {
    int i = key % ht->size;
    struct node *prev = NULL;
    struct node *curr = ht->chains[i];
    while (curr != NULL && curr->key != key) {
        prev = curr;
        curr = curr->next;
    }
    if (curr == NULL) {
        return;
    }
    if (prev == NULL) {
        ht->chains[i] = curr->next;
    } else {
        prev->next = curr->next;
    }
    free(curr);
}
```

**Each step.** Every `ChainStep` is one timestamped step, except `unlink`,
which is two. An operation that ends at `found`, `alreadyPresent`, `append` or
`notFound` then gets one more step, which settles the chain the way the linked
list ends every operation (agreed 1 December 2026). Delete's second `unlink`
step already does this.

| Step | Line (insert, search, delete) | Motion |
|---|---|---|
| `computeHash` | 2, 2, 2 | Bucket `index` in `compare`, label `onAccent` (v1's probe colours). Focus on the bucket |
| `visit` | 6, 5, 5 | Position 0: `initialisePointer(CURRENT)`, then `movePointerToNext` for each later one. In delete, `prev` follows a node behind: `initialisePointer(PREV)` at position 1, `movePointerToNext(PREV)` after. The node turns `highlightRightNode` when its key is the operation's, else `highlightNotRightNode` |
| `alreadyPresent`, `found` | 7, 6, – | Bucket in `accent` (v1's success colours) |
| `notFound` | –, 10, 10 | Bucket in `danger`; `curr` and `prev` fade (`resetPointers`) |
| `append` | 14 at position 0, else 16 | `createNodeAt(position, node, position + 1)`. Position 0: the bucket arrow fades in (`initialiseHead`); otherwise `linkLastToNew(last)`. Then `highlightRightNode(node)` and the bucket in `accent` |
| `unlink`, first step | 13 at position 0, else 15 | Position 0: `pointHeadToNext(bucketArrow, next)`, or `setHeadToNull` when it was the only node. Otherwise `morphNextPointerToArc(prev)`, or `setNextToNull(prev)` when it was the last |
| `unlink`, second step | 17 | `deleteNode(node)`, then `resetListAndColor(bucketArrow, head)`, which hides `curr` and `prev` and closes the chain up |
| Settle, after `found`, `alreadyPresent`, `append` or `notFound` | The same line as the step before | Every node in the chain goes back to `ink` (`resetColorNode`), and `curr` and `prev` fade (`resetPointers`), as `resetPointersAndColor` does for one node. The bucket keeps its colour, as v1's last bucket does |

**State and share links.**

- A chained table's state is `{ strategy: 'chaining', chains: number[][] }`,
  11 chains. A linear table's stays `HashSlot[]`. `GraphicalHashTable`
  restores either and runs, snapshots and redraws in whichever it holds;
  `data` is the keys bucket by bucket, each chain from its start.
- The share segment is `c`, then the 11 buckets joined by `-`, each bucket
  its keys as two digits in chain order: `c-1223---------` has 12 and 23 in
  bucket 1. An empty chained table is `c----------`. A segment with the wrong
  number of buckets, a key outside 0–99, a key in the wrong bucket, or a key
  twice is ignored, as a malformed link is today.
- Until the picker (3b), Clear and New hash table build a fresh table, which
  is linear probing. Only a `c` link opens chaining in checkpoint 1. From 3b
  they keep the strategy the picker shows, as the heap's keep its order.

**The stage follows the active row (agreed 1 December 2026).** Fitting all
11 rows drew the table at about 40% of the linked list's size on a laptop and
15% on a phone. So every visualiser page now gets a smallest scale, as the
daily list puzzles already have: nodes are never narrower than the `24.33px`
they are when a 6-node list fits a `390px` phone (`24.33 / nodeDiameter`). A
drawing that would need to shrink further is panned instead, and it now pans
up and down as well as sideways:

- With a step's focus, the stage keeps the focus in view, centring it when it
  would leave the stage, as it already does sideways.
- With no focus (at rest, or a drawing that's just opened), the drawing starts
  from its top-left, so bucket 0 shows first.
- Each direction pans only when the drawing overflows it at the smallest
  scale. A drawing that fits up and down stays centred up and down, as the
  daily's wide lists are today, and one that fits sideways stays at its left
  end, as now. The focus counts as in view up and down by the same margin as
  sideways.
- Nothing changes for a drawing that fits at or above the smallest scale.
  Screenshots of every visualiser's random data on a laptop and a phone check
  which ones that is. The constant moves out of `crumbs/CrumbStages.tsx`
  so the visualiser page and the daily share it.
- Only visualisers whose steps report a focus get the smallest scale (agreed
  2 December 2026, after review found long sorting arrays and wide trees cut
  off on a phone). Today that's the linked list and the hash table, which
  says so as a property of its topic, not with a check on the slug. Sorting,
  BST and AVL report no focus, so the stage couldn't follow them. They keep
  shrinking to fit, as before this step. Making them follow is a later step
  of its own.

**Details the tests pin down**, where the table above leaves room:

- Only the bucket being worked on is ever lit. It turns `compare` at
  `computeHash`, and `accent` at `found`, `alreadyPresent` and `append`.
- After the last step of every operation, every node is `ink` and `curr`
  and `prev` are hidden. The bucket stays lit as the step before left it.
- `curr` is hidden until the first `visit`, and stays under the node at
  `found` and `alreadyPresent`. "Under node `p`" means as the linked list
  places it: centred on the node, its top between the node's centre and one
  diameter below. In delete, `prev` is hidden at position 0 and one node
  behind `curr` after that.
- At rest every node is `ink`. Each chain shows `n − 1` node arrows (the last
  node's is hidden), straight and level with the row. The bucket arrow shows
  only when the chain has nodes; it starts at the box's right edge.
- The `data-hash-chain-node` and `data-hash-chain-key` attributes sit on the
  `<circle>` and `<text>` themselves.
- A bucket's number is centred level with the box, left of its left edge.
- Every step's bounds hold all 11 buckets. The focus holds the bucket at
  `computeHash` and node `p` at a `visit`.
- The C shown matches the snippets above exactly.
- The narration title is "Insert 34" (and so on) on every step, with v1's
  "Finished…" text at the end.
- A theme switch redraws the same chains in the new colours.

**You'll know it's done when** behaviours 1 to 5 pass, and screenshots of a
table with three chains of different lengths, next to the linked list
visualiser, look like one app on desktop and on a `390px` phone.

**Done:** merged in #137.

### 1d. Tidy

The tidy rules (size, stages, comments, tests) over checkpoint 1's files.

**Done:** merged in #139.

---

## Checkpoint 2, step by step

```
2a. Rust quadratic & double hashing ──► 2b. Their code, share links & step player ──► 2c. Tidy
```

### Decisions

Agreed on 2 December 2026:

- **Dedicated `ComputeSecondHash` step for double hashing:** right after
  `ComputeHash`, double hashing emits `ComputeSecondHash { key, modulus: 7, step }`,
  so `int step = 7 - (key % 7);` highlights as its own step in Step 2b.
  `probes` still counts only `Probe` steps.
- **Wrap arc only when `nextIndex < prevIndex`:** the `10 → 0` wrap arc fades
  in only when the pointer moves back toward the left end of the row (linear,
  quadratic, and double hashing alike), staying hidden on quadratic full-lap
  probes that stay put (`3 → 3`) or slide right (`3 → 5 → 9`).
- **Negative keys and non-11 capacities in double hashing:**
  `h₂(k) = 7 - key.rem_euclid(7)` with constant `DOUBLE_HASH_MODULUS = 7`,
  matching `rem_euclid` for `h₁` (including `i32::MIN`) and accepting any
  `capacity >= 1`.
- **Empty `q`/`d` share links and validation:** empty quadratic and double
  tables share as `q----------------------` and `d----------------------` (bare
  `empty` stays linear), and `q…`/`d…` validation checks each occupied key along
  that strategy's probe sequence.

### 2a. Rust quadratic probing and double hashing

Linear, quadratic and double hashing share one probing loop in
`game-server/crumbs/src/hash_table.rs`, differing only in the offset of
probe `i` (`0..capacity`): `i`, `i²` or `i · h₂(k)`. v1's insert, search and
delete rules (tombstones, set semantics, at most `capacity` probes, same
validation errors) stay unchanged.

- **Rust public interface (`game-server/crumbs/src/hash_table.rs`):**
  - `pub const DOUBLE_HASH_MODULUS: usize = 7;`
  - `#[derive(Debug, Clone, Copy, PartialEq, Eq)] pub enum Probing { Linear, Quadratic, Double }`
  - New `HashStep` variant: `ComputeSecondHash { key: i32, modulus: usize, step: usize }`
    (camelCase wire tag `"computeSecondHash"`, `deny_unknown_fields`), emitted by
    `Probing::Double` immediately after `ComputeHash`. `HashRunResult.probes`
    still counts only `HashStep::Probe` steps.
  - `pub fn run_probing(capacity: usize, slots: &[HashSlot], op: HashOp, probing: Probing) -> Result<HashRunResult, String>`
  - `pub fn run(capacity: usize, slots: &[HashSlot], op: HashOp) -> Result<HashRunResult, String>`
    stays unchanged (linear probing).
  - Offsets for `i = 0..capacity` (1-based `probe_number = i + 1`), with
    `start = i128::from(key).rem_euclid(capacity as i128) as usize`:
    - `Linear`: `(start + i) % capacity`
    - `Quadratic`: `((start as u128 + (i as u128) * (i as u128)) % (capacity as u128)) as usize`
    - `Double`: `step = DOUBLE_HASH_MODULUS - i128::from(key).rem_euclid(DOUBLE_HASH_MODULUS as i128) as usize`,
      `((start as u128 + (i as u128) * (step as u128)) % (capacity as u128)) as usize`
  - Validation errors stay identical to v1: `capacity == 0` returns
    `"capacity must be at least 1"`, and `slots.len() != capacity` returns
    `"capacity is {capacity} but {} slots were given"`.
- **Wire (`game-server/crumbs/src/step_log_wire.rs`):**
  - New `algorithm` tags `"hash-table-quadratic"` and `"hash-table-double"`,
    taking `{ algorithm, capacity, slots, op }` with `deny_unknown_fields` and
    field-naming errors, returning `HashRunResult` JSON.
- **TypeScript (`client/src/Services/crumbs/`):**
  - `hashTableTypes.ts`: `export type ProbingStrategy = 'linear' | 'quadratic' | 'double';`
    and add `| { kind: 'computeSecondHash'; key: number; modulus: number; step: number }`
    to `HashStep`.
  - `crumbs.ts`: re-export `ProbingStrategy`, and extend
    `runHashTableStepLog(request: HashTableRequest, strategy?: ProbingStrategy): HashRunResult`
    (defaults to `'linear'`, ignores extra properties and any `request.algorithm`,
    throws synchronously before `loadCrumbs()`).
  - Update the two exhaustive TypeScript switches on `HashStep`
    (`visualState.ts`'s `pointerForStep` and `stepLines.ts`'s `lineForStep`) to
    handle `'computeSecondHash'` so `tsc` stays green.

**You'll know it's done when** `cargo test` passes for each probe sequence
(including quadratic's repeats and "Table full" with empty buckets) alongside
the WASM boundary tests, and v1's linear tests pass unchanged.

**Done:** merged in #142.

### 2b. Their code, share links and step player

- **C snippets and line mapping (`codeSnippets.ts`, `stepLines.ts`):**
  - Keep `insertCodeSnippet`, `searchCodeSnippet`, `deleteCodeSnippet` exported unchanged for linear probing.
  - Add quadratic probing snippets (identical line numbers; probe expression changes to `(start + i * i) % ht->size`) and double hashing snippets (inserts `int step = 7 - (key % 7);` at line 3 and uses `(start + i * step) % ht->size`, shifting every line below line 2 by `+1`).
  - `snippetFor(kind, strategy = 'linear')` and `lineForStep(kind, step, lastProbed, strategy = 'linear', hadTombstone = false)` default to `'linear'` and `false` so v1 callers keep working, while `hadTombstone` stops a quadratic revisit from highlighting `target = idx;` a second time.
- **Wrap arc (`visualState.ts`):**
  - The wrap arc fades in on a `probe` step iff `prev.pointer.status === 'shown' && step.index < prev.pointer.index`, and hides on all other steps (so linear keeps `10 → 0`, quadratic shows on `9 → 5`, `5 → 3`, `9 → 4`, `4 → 1` and hides on `3 → 3`, `3 → 5`, `5 → 9` and non-probe steps, and double hashing shows whenever `nextIndex < prevIndex`).
- **Producer, state, and share links (`HashTableAnimationProducer.ts`, `probingState.ts`, `shareEncoding.ts`, `GraphicalHashTable.ts`, `topics.ts`):**
  - `HashTableAnimationProducer` takes an optional 4th argument `strategy: ProbingStrategy = 'linear'` and passes it to `snippetFor` and `lineForStep`.
  - `probingState.ts` exports `ProbingTableState` (`{ strategy: Exclude<ProbingStrategy, 'linear'>; slots: HashSlot[] }`), `isHashSlotList`, and `isProbingTableState`.
  - `GraphicalHashTable` stores `{ strategy: ProbingStrategy; slots: HashSlot[] } | ChainedTableState`. `loadSlots(slots, strategy = 'linear')` accepts any probing strategy; `snapshotState()` returns bare `HashSlot[]` for `'linear'`, `{ strategy, slots }` for `'quadratic' | 'double'`, and `{ strategy: 'chaining', chains }` for `'chaining'`. `restoreState` accepts all three. `load()` and `generate()` stay linear until Checkpoint 3's picker.
  - `encodeHashTableSlots(slots, strategy = 'linear')` keeps `empty`/`s…` for linear and writes `q…`/`d…` (always 23 chars, including `q----------------------` and `d----------------------` when all 11 buckets are empty).
  - `decodeHashTableShare(segment)` keeps `{ kind: 'slots', slots }` for `empty`/`s`/`S`, adds `{ kind: 'probing', strategy: 'quadratic' | 'double', slots }` for `q`/`Q`/`d`/`D`, and keeps `c`/`C` and plain two-digit key lists unchanged.
  - `isValidProbingSlots(slots, strategy)` checks distinct keys and verifies each occupied key is reachable along `strategy`'s 11-probe sequence from `key.rem_euclid(11)` with no `empty` bucket encountered before its index.

| Element or motion | From |
|---|---|
| Everything | v1's buckets, pointer, tombstone, wrap arc and motions, unchanged |

**You'll know it's done when** behaviours 6 to 11 pass.

**Done:** merged in #143.

### 2c. Tidy

The tidy rules over checkpoint 2's files.

**Done:** merged in #148.

---

## Checkpoint 3, step by step

```
3a. e2e spec ──► 3b. Shared picker ──► 3c. Re-insert on switch ──► 3d. Looks & phone pass ──► 3e. Tidy
```

Its open questions were answered on 10 December 2026: the picker is copied
from the heap (see "Staying clear of the heap"), and a switch that can't fit
the keys is reported on the Operations error line, scrolled into view (see the
decisions).

### 3a. e2e spec

The tests for behaviours 12 to 15, written by a separate test writer against
`e2e/support/`, plus 3b's picker, Clear and New. They land red, each listed in
`e2e/known-failures/hash-table-picker.json` with the step that fixes it, and
3b and 3c take entries off the list as tests start passing.

The spec reads the plan this way, which 3b and 3c build to:

- The picker's radios are labelled "Linear probing", "Quadratic probing",
  "Double hashing" and "Separate chaining", in that order, and a switch is
  narrated as "Switch to" plus the label in lower case ("Switch to separate
  chaining").
- A switch's run starts with an empty table drawn as the new strategy, then
  inserts the keys one at a time in bucket order, each with that strategy's
  own insert steps, as the heap's rebuild clears and then appends. The keys
  drawn only ever grow, and a trailing settle step after the last key (as
  chaining's operations end with) shows the same final table.
- A refused switch plays nothing: the narration, the playback position, the
  table and the share link stay as they were, and the picker goes back to the current strategy. The
  error line reads `<key> doesn't fit under <strategy>, so the table stays on
  <strategy>.`, with the strategies in lower case. A straight or curly
  apostrophe both pass. The line is fully on screen afterwards, on a 1280×720
  desktop and on a 390×844 phone, where the page scrolls down to it.
- New hash table keeps v1's random table (5 or 6 distinct keys from 0 to 99,
  two sharing a home bucket, no tombstones), placed under the current
  strategy: every key sits on its own probe sequence with every bucket before
  it full.
- The header fits at 1440, 600 and 390 pixels wide with any strategy checked,
  and Tab moves through it in reading order, as the heap's does. At 1440 the
  picker sits on the brand's row. Below the header's wrap width it sits under
  the brand, and on a 390px phone its four radios may wrap onto two rows,
  which the mock-ups showed and the 10 December decision accepted.

**You'll know it's done when** they run and fail only because there's no
picker yet, except two that fail first on what 3b changes: Clear on a chained
table, which today's Clear redraws as a probing row, and New hash table on a
double-hashing table, which today places keys by linear probing.

### 3b. Shared picker

Copy the heap's shared picker from `heap` (at `3112f578`), byte for byte, with
none of the heap's own files:

- `client/src/visualiser/VariantPicker.tsx` and `VariantPicker.module.css`.
- The picker slot in `Visualiser.tsx`, `VisualiserHeader.tsx` and
  `VisualiserHeader.module.css`.
- `TopicVariant`, `TopicVariants` and `Topic.variants` in `topics.ts`.
- `GraphicalDataStructure.emptyVariantState()`,
  `VisualiserController.clearDataStructure()` (which `generateDataStructure`
  calls), and `session.clear` calling it, so Clear and New keep a topic's
  variant.
- `e2e/support/header-picker.ts` (`HeaderVariantPicker`), copied by the 3a
  test writer.

Then the hash table declares its variants: a picker named "Collision
strategy" with "Linear probing", "Quadratic probing", "Double hashing" and
"Separate chaining". Each runs a switch command (`switchToLinear`,
`switchToQuadratic`, `switchToDouble`, `switchToChaining`), kept out of the
Operations menu with `menu: 'hidden'` as the heap's are, and narrated as
"Switch to quadratic probing". `current` reads the strategy from
`snapshotState`. `emptyVariantState` gives an empty table of the current
strategy. The share link already carries the strategy (`s`, `q`, `d`, `c`).

The hash table holds its strategy on the client and passes it to Rust with
each operation, so this step also:

- makes New hash table insert v1's random keys under the current strategy,
  where it builds a linear table today;
- makes a switch on an empty table change the strategy, drawn as that
  strategy's empty table and narrated "Switch to …". A switch on a table with
  keys is 3c's, so until then it leaves the table and strategy as they were.

`session.test.ts` gains the heap's test that `emptyVariantState` returns
`undefined` by default and Clear and New still work, copied unchanged.

The unit tests read the step this way:

- A switch on an empty table returns no error from `run()`, including a switch
  to the strategy the table already has. Once its run finishes, every bucket
  is where a fresh empty table of that strategy draws it, with no keys or DEL.
  Whether it animates is left open.
- In 3b, a switch on a table with keys mustn't throw, and leaves the state and
  drawing exactly as they were. What `run()` returns for it is left open. 3c
  replaces these tests.
- `emptyVariantState()` doesn't change the table, and restoring what it
  returns gives an empty table of the same strategy. For linear probing,
  `undefined` is enough.
- `variants.current` reads every shape `snapshotState` gives, and returns
  `undefined` for anything that isn't a hash table.

The header wraps the picker under the brand at 1279px and below, not the
heap's 1120px: with four strategies the one-row header overlapped the
structure nav's More button from 1250px down, and cut off the theme toggle
from about 1160px (found by Copilot on #157). Only the picker's two wrap rules
moved to the new width; the 1120px block that hides the Debugger and Crumbs
labels stays. When the heap merges, its copy of `VisualiserHeader.tsx` and
`VisualiserHeader.module.css` takes this version.

The switch commands are marked `noTimeline`, sorting's existing flag for a
command that redraws without a run, so the stage refits after a switch.
Without it, an empty row switched to chaining kept the row's camera and cut
the column off. An e2e test checks both directions at 1440×1000, since at the
hash table's smallest scale the 11 buckets of a column don't fit 720px. 3c may
drop the flag once a switch has its own run.

**You'll know it's done when** the picker shows for the hash table and for no
other topic, and Clear and New keep the strategy it shows. The e2e tests for
the picker, the header's fit, and Clear and New on `c`, `q` and `d` links come
off `e2e/known-failures/hash-table-picker.json`.

### 3c. Re-insert on switch

Changing strategy re-inserts the keys under the new one, as one animated run,
using each strategy's own insert motions. The step's plan follows how the heap
built its rebuild, so the two work the same way. A rebuild that would drop a
key changes nothing, as the decisions above say. A refused switch's error
shows on the Operations error line, which today only shows errors from runs
the Operations panel started. Showing the last run's error whoever started it,
and scrolling it into view, is a change for every topic with a picker, not one
for the hash table.

A refused switch must also leave the current run alone. Today
`VisualiserController.doOperation` finishes the run in flight before it calls
the command, and the session then replaces the narration, and with
`noTimeline` resets the zoom. So in 3b a switch on a table with keys keeps the
keys but still replaces the run (found in 3b's Sol review). 3c checks whether
the keys fit before anything finishes or redraws, so a refusal changes
nothing, the playback position included, as the 3a spec checks.

**You'll know it's done when** behaviours 12 to 15 pass, including the
quadratic table that can't take `0, 11, …, 66` and a chained table of 12 keys.

### 3d. Looks and phone pass

Screenshots and a video of all four strategies, on desktop and a `390px`
phone, light and dark, with sorting and the linked list beside them at the same
speed. Fix whatever they show.

### 3e. Tidy

The tidy rules over checkpoint 3's files.

---

## Tidy checkpoint

```
Ta. Structure ──► Tb. Comments ──► Tc. Tests ──► Td. Checks ──► Into dev
```

Its scope and rules get agreed before it starts. The debugger rewrite's are the
starting point: 300 lines per source file and 500 per test file, stages as one
named value instead of loose flags, the no-comments skill, and tests pruned
without coverage dropping.

---

## Follow-ups

- **Resizing and rehashing.** A configurable size and an animated rehash past a
  load factor. 23 buckets won't fit a phone as a row, so this needs a layout
  decision, and share links become variable length.
- **Map mode.** `put(key, value)`, `get(key)` and `delete(key)`, with each
  bucket and chain node showing `key → value`. The keypad needs a second input.
- **Cuckoo hashing.** Two tables and eviction cycles. Needs resizing first.
- **Daily puzzles.** Pile-up, Tombstone maze, and Linear vs quadratic (in
  `docs/puzzle-ideas.md`). They need the daily game launched (#101).
- **Rename `crumbs.wasm` to `algorithms.wasm`.** It touches every step-log
  file the heap is changing, so it waits until the heap has merged.
- **Stage pan reset and resize while overflowing (from #137 review).** For
  checkpoint 3, when the picker switches an overflowing drawing or the viewport
  resizes mid-run, have `stageCamera` start `reset-fit` from a fresh top-left
  pan and keep `ResizeObserver` centred on the step's `focus` while paused
  mid-run.
- **Phone wrap arc framing (from #143 review).** At 390px width, quadratic wrap
  probes clip bucket 0 and the wrap arrowhead when camera panning follows a
  mid-row bucket at minimum readable scale; review this during step 3d.
