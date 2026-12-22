# Bugs discovered by Bombadil

Deferred client bugs found while building Bombadil coverage across `structs.sh`.
Fix these in a dedicated follow-up phase after Bombadil coverage finishes. Each
fix must include before/after verification videos proving reproduction and fix,
and remove any temporary action-generator workaround recorded below.

- **B1. In-flight `createTree`/`load` fade-in resurrects hidden edges/nodes.**
  - **Found by:** `bstSettledTreeValid` (`1c.1`, 2/3 live runs on `/visualiser/binary-search-trees` and `/-1-2-3`).
  - **Repro:** Click `New binary search tree` (or load a tree), then within 400ms run `Rotate right`/`Rotate left`/`Delete` on a node with a child and skip/finish playback before the 400ms fade ends. A permanent `opacity: 1` stub edge (`DEFAULT_STUB_X = 32`, `lineDiffY = 75`) reappears pointing at empty space.
  - **Root cause:** `VisualiserController.doOperation` calls `this.finish()` on `currentTimeline` only, not element-owned `svg.js` timelines from `BSTCreateAnimationProducer.createTree` / `load` / `addBlock` (unlike `session.retheme`, which calls `finishDrawing(this.target)` first). Also affects linked lists, AVL, and sorting (`Add values` → immediate sort).
  - **Temporary gate:** `bombadil/visualiser/treeActions.ts` waits while `drawingSelfAnimatingCell.current` is true (`bstSettledTreeValid` and `avlSettledTreeValid` stay strict). Remove that gate when fixing B1.

- **B2. Merge sort row-2 drops and Quick sort end pointers clip outside the stage mid-step.**
  - **Found by:** `sortingActiveBarsInView` pre-PR audit (`1d.2`).
  - **Repro:**
    - *Merge sort:* Open `/visualiser/sorting-algorithms` on a `390x844` phone (7 bars, tallest near 99) or desktop (10 bars), run Merge sort, and observe or pause during a `moveDown` step before the step ends. The highlighted bar drops by `maxBarHeight + 42` below the `354px` phone stage (~448px) before `Stage` refits on the next step change (and stays clipped indefinitely if paused mid-step).
    - *Quick sort:* On a `390x844` phone (7 bars), run Quick sort when the pivot lands at index `0` or `len - 1`; `initialisePointers` places `j` at index `-1` (left edge ~`-11px`) or `i` at index `len` before the step finishes and `Stage` refits.
  - **Root cause:** Neither `SortsMergeAnimationProducer` nor `SortsQuickAnimationProducer` overrides `stepBounds` (unlike linked list, BST, and hash table), so `Stage.tsx` only refits on step changes from already-visible geometry instead of zooming out ahead of the drop row and `-1`/`len` pointer positions.
  - **Temporary gate:** `bombadil/visualiser/sortingProperties.ts` skips `sortingActiveBarsInView` via `isAffectedByMissingSortStepBounds(codePanelCell.current)` while Merge sort or Quick sort is `playing` or `paused` (Bubble, Insertion, and Selection sort stay strict). Remove that gate when fixing B2.

- **B3. The debugger console prints a `gcc` line for a file that was never compiled.**
  - **Found by:** `2a.1` probe runs on `/debugger`.
  - **Repro:**
    - *Mid-compile:* open one file, click `Compile`, and select another file before the session starts. The console prints `gcc -g <second file> -o a`, although the first file was compiled and is the one being debugged.
    - *During a session:* start a session, then select another file. The console prints a second `gcc -g <second file> -o a` line, although nothing was compiled.
  - **Root cause:** the effect in `Console.tsx` that prints the `gcc` line depends on `currFocusFilePath` as well as `isSessionActive`, and reads the selected file rather than the file the session was started with.
  - **Temporary gate:** `sessionCommandMatchesProgram` (`bombadil/debugger/debuggerProperties.ts`) is skipped once another file is selected after clicking `Compile` (`fileSwitched` in `compileWatch.ts`). Remove that gate when fixing B3.
