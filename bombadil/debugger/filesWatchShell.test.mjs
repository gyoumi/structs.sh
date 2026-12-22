// filesWatch.ts, event shellRan (2c.2): a command entered at the console's
// prompt changed the tree. The pane's model takes the new tree; when rm took
// the open file it stays selected as after Delete (B14: fileDeleted, same file
// and folder). Nothing else changes, also with a dialog open.
import { describe, it } from 'node:test';
import {
  CLOSED, creating, DELETING, expectNext, expectSame, file, fileDeleted, folderDeleted, inFolder, loaded, NOTHING, onFile, TREE,
  UNLOADED, withChild, without,
} from './filesWatchTestKit.mjs';

const HELLO = 'root/work/hello.c';
const COUNTER = 'root/work/counter.c';
const shellRan = (tree, removed = null) => ({ type: 'shellRan', tree, removed });
const TOUCHED = withChild(TREE, 'root/work', file('a.c'));
const NO_HELLO = without(TREE, HELLO);
const NO_COUNTER = without(TREE, COUNTER);
const EXPANDED = ['root', 'root/work'];

describe('shellRan from unloaded', () => {
  it('is ignored', () => {
    expectSame(UNLOADED, shellRan(TOUCHED), 'no page is loaded');
    expectSame(UNLOADED, shellRan(NO_HELLO, HELLO), 'no page is loaded');
  });
});

describe('shellRan from loaded', () => {
  it('replaces the tree; expanded folders, selection and dialog stay', () => {
    for (const selection of [NOTHING, inFolder('root/lists'), onFile(HELLO), onFile(HELLO, 'root/lists'), fileDeleted(COUNTER), folderDeleted('root/empty')]) {
      expectNext(loaded({ expanded: EXPANDED, selection }), shellRan(TOUCHED), loaded({ tree: TOUCHED, expanded: EXPANDED, selection }),
        `touch a.c in the console: the tree has a.c; selection ${selection.status} is untouched`);
    }
  });
  it('rm of the open file: fileDeleted, same file and folder, as after Delete (B14)', () => {
    expectNext(loaded({ expanded: EXPANDED, selection: onFile(HELLO) }), shellRan(NO_HELLO, HELLO), loaded({ tree: NO_HELLO, expanded: EXPANDED, selection: fileDeleted(HELLO) }),
      'measured: rm of the open file leaves it selected as Delete does');
    expectNext(loaded({ expanded: EXPANDED, selection: onFile(HELLO, 'root/lists') }), shellRan(NO_HELLO, HELLO), loaded({ tree: NO_HELLO, expanded: EXPANDED, selection: fileDeleted(HELLO, 'root/lists') }),
      'the folder for Create stays what it was');
  });
  it('rm of another file: the open file stays open', () => {
    expectNext(loaded({ expanded: EXPANDED, selection: onFile(HELLO) }), shellRan(NO_COUNTER, COUNTER), loaded({ tree: NO_COUNTER, expanded: EXPANDED, selection: onFile(HELLO) }),
      'counter.c is not the open file');
    expectNext(loaded({ expanded: EXPANDED, selection: inFolder('root/work') }), shellRan(NO_HELLO, HELLO), loaded({ tree: NO_HELLO, expanded: EXPANDED, selection: inFolder('root/work') }),
      'no file is open');
  });
  it('rm of a file already deleted and selected: still fileDeleted', () => {
    expectNext(loaded({ expanded: EXPANDED, selection: fileDeleted(HELLO) }), shellRan(NO_HELLO, HELLO), loaded({ tree: NO_HELLO, expanded: EXPANDED, selection: fileDeleted(HELLO) }),
      'the file was recreated and removed again; the selection was already fileDeleted');
  });
  it('a dialog open: the tree is still replaced and the dialog stays', () => {
    for (const dialog of [creating('file', 'n.c'), creating('folder', ''), DELETING]) {
      expectNext(loaded({ expanded: EXPANDED, selection: inFolder('root/work'), dialog }), shellRan(TOUCHED), loaded({ tree: TOUCHED, expanded: EXPANDED, selection: inFolder('root/work'), dialog }),
        `the ${dialog.status} dialog does not stop what the console already did`);
    }
    expectNext(loaded({ expanded: EXPANDED, selection: onFile(HELLO), dialog: DELETING }), shellRan(NO_HELLO, HELLO), loaded({ tree: NO_HELLO, expanded: EXPANDED, selection: fileDeleted(HELLO), dialog: DELETING }),
      'the event applies in full under a dialog: the open file was removed');
  });
  it('the same tree object: the same state, whatever removed says', () => {
    const states = [loaded(), loaded({ expanded: EXPANDED, selection: onFile(HELLO) }), loaded({ expanded: EXPANDED, selection: inFolder('root/work'), dialog: creating('file', 'x') })];
    for (const state of states) {
      expectSame(state, shellRan(TREE), `the command changed nothing (selection ${state.selection.status}, dialog ${state.dialog.status})`);
      expectSame(state, shellRan(TREE, null), 'pwd, ls, cd and refusals leave the tree object as it was');
    }
    expectSame(loaded({ expanded: EXPANDED, selection: onFile(HELLO), dialog: CLOSED }), shellRan(TREE, HELLO), 'the tree object is unchanged, so nothing was removed');
  });
});
