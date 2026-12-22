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
    - *Onboarding restart (`2a.2`):* start a session, then click the onboarding button (`.onboardingButton`). Its `resetRootPaths` selects the root folder, and the console prints `gcc -g root -o a`.
  - **Root cause:** the effect in `Console.tsx` that prints the `gcc` line depends on `currFocusFilePath` as well as `isSessionActive`, and reads the selected file rather than the file the session was started with.
  - **Temporary gate:** `sessionCommandMatchesProgram` (`bombadil/debugger/debuggerProperties.ts`) is skipped once another file is selected after clicking `Compile` (`fileSwitched` in `compileWatch.ts`); an onboarding restart counts as selecting `root` (`debuggerExtractor.ts`). Remove that gate when fixing B3.

- **B4. Undo in the editor brings back the previous file's code and saves it into the open file.**
  - **Found by:** `2a.2` probes on `/debugger`; `editorShowsOwnCode` fails when the gate is removed.
  - **Repro:** Open file A, then file B, then press `Ctrl/Cmd+Z` in the editor. The editor shows A's code, and A's code is saved over B in `localStorage` (B's code is lost). Pressing undo right after opening the first file empties that file. Ace may also merge a file load with an edit made straight after it, so one undo removes both.
  - **Root cause:** `CodeEditor.tsx` passes the file's text to react-ace as `value`; react-ace loads it with `editor.setValue` (`react-ace/lib/ace.js`, `componentDidUpdate`), which Ace records in the same undo history as typing. Undoing it fires a normal change, which `handleSetCode` saves into the file now open.
  - **Temporary gate:** `undoEdit` (`bombadil/debugger/editorActions.ts`) only runs while `undoable > 0` (`editorWatch.ts`): undo only the spec's own edits since the file was opened, each started in a new undo group. Remove that gate when fixing B4.

- **B5. A compile error leaves no inspector tab selected.**
  - **Found by:** `2a.2` probes on `/debugger`; `inspectorTabSelected` and `viewSettingsKept` fail when the gate is removed.
  - **Repro:** Open `compile_error.c` (or any file with a syntax error) and click `Compile`. Neither `Configure` nor `Inspect` is selected (`aria-selected="false"` on both) and the inspector pane is blank until a tab is clicked.
  - **Root cause:** the `compileError` handler in `client/src/Services/debugger/buildDebuggerEvents.ts` calls `updateCurrFocusedTab('2')`, but the inspector in `DevelopmentMode.tsx` only has tabs `0` (Configure) and `1` (Inspect).
  - **Temporary gate:** `isTabSelected` and `areViewSettingsKept` (`bombadil/debugger/editorChecks.ts`) accept no selected tab while `tabBlankedByError` is set: since the last tab click or reload, a compile was rejected, or a compile that could fail was superseded before it settled, so its error may still land (`debuggerExtractor.ts`). Remove that gate when fixing B5.

- **B6. The onboarding tour's X button does not end the tour, except on the last step.** (Minor.)
  - **Found by:** `2a.2` probes on `/debugger`.
  - **Repro:** Start the tour and click a tooltip's X (or press Escape, or click the overlay). The tooltip is replaced by a beacon for the *next* step; clicking it shows that step. The only ways out are `Skip` or going on from the last step (`Last` or its X).
  - **Root cause:** `handleJoyrideCallback` (`onboardingStore.ts`) treats every `STEP_AFTER` that is not `prev` as moving on, including a close, and never stops the tour on it.
  - **Temporary gate:** none needed; `tourAdvances` only asks that the step changes.

- **B7. Two onboarding task steps go the wrong way.** (Minor.)
  - **Found by:** `2a.2` probes on `/debugger`.
  - **Repro:**
    - *Same file:* reach "The Code Editor" (a file is open), click `Back` to "Opening a file", then click the file that is already open. The tour stays on "Opening a file"; only another file moves it on.
    - *After Back:* from "The Code Editor", click `Back` to "Opening a file" and open another file. The tour goes back to "Root Directory Content" instead of forward.
  - **Root cause:** the "Opening a file" step advances from an effect on `onboardingCurrFile` (`DevelopmentMode.tsx`), which does not change when the same file is chosen again. After a task, `handleJoyrideCallback` computes the next index from joyride's last `action`, which is still `prev` from the `Back` click.
  - **Temporary gate:** `tourAdvances` does not count a click on the file the editor already shows as a click that should move "Opening a file" on (`otherFileLabels` in `bombadil/debugger/tourExtractor.ts`). The backwards step needs no gate. Remove that gate when fixing B7.
