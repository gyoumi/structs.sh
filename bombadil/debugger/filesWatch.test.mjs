// filesWatch.ts: the file manager (tree pane, Create/Delete dialogs, which file is
// open and which folder Create uses) as a pure reducer over what a person does
// (2c.1). Paths are names joined by '/', from 'root'. Selection statuses
// fileDeleted and folderDeleted model B14: a deleted item stays selected.
// The queries (nodeAt, parentOf, openText, visibleRows, createOutcome) and longer
// sequences are in filesWatchQueries.test.mjs.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EMPTY_TEXT, NO_FILES } from './filesWatch.ts';
import {
  CANCELLED, clickCreate, clickFile, clickFolder, CLOSED, CONFIRMED, creating, DELETE_CLICKED, DELETING, edited,
  ERASED, EVERY_EVENT, expectNext, expectSame, file, fileDeleted, folder, folderDeleted, inFolder, load, loaded,
  NOTHING, onFile, root, show, TREE, typed, UNLOADED, withChild, without, withText,
} from './filesWatchTestKit.mjs';

const HELLO = 'root/work/hello.c';
const COUNTER = 'root/work/counter.c';
const LINKED = 'root/lists/linked_list.c';
const ALL_EXPANDED = ['root', 'root/work', 'root/lists', 'root/empty'];
const SELECTIONS = [NOTHING, inFolder('root/work'), onFile(HELLO), fileDeleted(HELLO), folderDeleted('root/empty')];
// hello.c in two folders, each with its own text.
const TWINS = root(folder('work', file('hello.c', 'W')), folder('lists', file('hello.c', 'L')));

describe('NO_FILES and EMPTY_TEXT', () => {
  it('NO_FILES is the unloaded state', () => {
    assert.deepEqual(NO_FILES, UNLOADED, `NO_FILES should be ${show(UNLOADED)}; got ${show(NO_FILES)}`);
  });
  it('EMPTY_TEXT is textHash(\'\'), the text the live wiring sees for a new file', () => {
    assert.equal(EMPTY_TEXT, '0:811c9dc5', `EMPTY_TEXT should be textHash('') = "0:811c9dc5" (length 0, FNV-1a offset basis), so a new empty file matches the stored hash; got ${show(EMPTY_TEXT)}`);
  });
});

describe('transition from unloaded', () => {
  it('loaded gives a fresh page: only root, collapsed, nothing selected, no dialog', () => {
    expectNext(UNLOADED, load(), loaded(), 'the first state after a page load');
    expectNext(UNLOADED, load(root()), loaded({ tree: root() }), 'an empty root loads too');
  });
  it('ignores everything else, returning the same object', () => {
    for (const event of EVERY_EVENT.filter((e) => e.type !== 'loaded')) expectSame(UNLOADED, event, `unloaded ignores ${event.type}`);
  });
});

describe('transition on loaded (a reload) from loaded', () => {
  it('resets to a fresh page with the tree loaded, whatever was going on', () => {
    const fresh = loaded({ tree: TWINS });
    for (const selection of SELECTIONS) {
      for (const dialog of [CLOSED, creating('file', 'a.c'), DELETING]) {
        expectNext(loaded({ expanded: ALL_EXPANDED, selection, dialog }), load(TWINS), fresh,
          `a reload forgets expanded folders, the selection (${selection.status}) and the dialog (${dialog.status}), and shows the stored tree`);
      }
    }
  });
});

describe('a dialog is modal', () => {
  const blocked = [clickFolder('root'), clickFolder('root/work'), clickFile(HELLO), clickCreate('file'), clickCreate('folder'), DELETE_CLICKED, edited('X')];
  it('while a create or delete dialog is open, clicks in the tree, Create, Delete and edits are ignored', () => {
    for (const dialog of [creating('file', 'a.c'), creating('folder', ''), DELETING]) {
      const s = loaded({ expanded: ['root', 'root/work'], selection: onFile(HELLO), dialog });
      for (const event of blocked) expectSame(s, event, `the ${dialog.status} dialog covers the page, so ${event.type} does nothing`);
    }
  });
  it('while no dialog is open, typing a name, Backspace, Cancel and confirm are ignored', () => {
    for (const selection of SELECTIONS) {
      for (const event of [typed('a.c'), ERASED, CANCELLED, CONFIRMED]) expectSame(loaded({ expanded: ['root'], selection }), event, `no dialog is open (selection ${selection.status}), so ${event.type} does nothing`);
    }
  });
  it('the delete dialog has no name field: typing and Backspace are ignored', () => {
    expectSame(loaded({ selection: onFile(HELLO), dialog: DELETING }), typed('a.c'), 'the delete dialog has only Cancel and Delete');
    expectSame(loaded({ selection: onFile(HELLO), dialog: DELETING }), ERASED, 'the delete dialog has only Cancel and Delete');
  });
});

describe('transition on folderClicked', () => {
  it('a collapsed folder is expanded and selected; nothing, folder and folderDeleted become folder', () => {
    expectNext(loaded(), clickFolder('root'), loaded({ expanded: ['root'], selection: inFolder('root') }), 'measured: on load only root shows; clicking it expands and selects it');
    expectNext(loaded({ expanded: ['root'], selection: inFolder('root') }), clickFolder('root/work'), loaded({ expanded: ['root', 'root/work'], selection: inFolder('root/work') }), 'another folder becomes the one Create uses');
    expectNext(loaded({ expanded: ['root'], selection: folderDeleted('root/empty') }), clickFolder('root/lists'), loaded({ expanded: ['root', 'root/lists'], selection: inFolder('root/lists') }), 'selecting a folder after B14 folder delete leaves folderDeleted');
    expectNext(loaded({ expanded: ['root'], selection: inFolder('root/work') }), clickFolder('root/work'), loaded({ expanded: ['root', 'root/work'], selection: inFolder('root/work') }), 'expanding the folder already selected');
  });
  it('with a file open (or deleted) the status and file stay; only the folder changes', () => {
    expectNext(loaded({ expanded: ['root', 'root/work'], selection: onFile(HELLO) }), clickFolder('root/lists'), loaded({ expanded: ['root', 'root/work', 'root/lists'], selection: onFile(HELLO, 'root/lists') }), 'measured: selecting a folder keeps the file open');
    expectNext(loaded({ expanded: ['root', 'root/work'], selection: fileDeleted(HELLO) }), clickFolder('root/empty'), loaded({ expanded: ['root', 'root/work', 'root/empty'], selection: fileDeleted(HELLO, 'root/empty') }), 'B14: the deleted file stays selected, Create now uses root/empty');
  });
  it('an expanded folder is collapsed with every folder below it; the selection stays', () => {
    expectNext(loaded({ expanded: ['root', 'root/work'], selection: inFolder('root/lists') }), clickFolder('root/work'), loaded({ expanded: ['root'], selection: inFolder('root/lists') }), 'measured: collapsing leaves the selection alone');
    expectNext(loaded({ expanded: ALL_EXPANDED, selection: inFolder('root/work') }), clickFolder('root'), loaded({ expanded: [], selection: inFolder('root/work') }), 'collapsing root forgets the expanded folders inside it, the hidden selection stays');
    expectNext(loaded({ expanded: ['root', 'root/work'], selection: onFile(HELLO) }), clickFolder('root/work'), loaded({ expanded: ['root'], selection: onFile(HELLO) }), 'collapsing the folder of the open file keeps it open');
    expectNext(loaded({ expanded: ['root', 'root/lists'], selection: fileDeleted(LINKED) }), clickFolder('root'), loaded({ selection: fileDeleted(LINKED) }), 'fileDeleted stays as it is');
  });
  it('collapsing removes only paths below the folder, not siblings whose names start the same', () => {
    const tree = root(folder('work', folder('inner')), folder('workshop', folder('inner')), folder('work x'));
    const expanded = ['root', 'root/work', 'root/work/inner', 'root/workshop', 'root/workshop/inner', 'root/work x'];
    expectNext(loaded({ tree, expanded, selection: inFolder('root') }), clickFolder('root/work'), loaded({ tree, expanded: ['root', 'root/workshop', 'root/workshop/inner', 'root/work x'], selection: inFolder('root') }),
      '"root/workshop" and "root/work x" are not below "root/work" (below means starting with "root/work/")');
  });
  it('is ignored for a path that is not a folder in the tree', () => {
    const s = loaded({ expanded: ['root', 'root/work'], selection: inFolder('root/work') });
    for (const path of [HELLO, 'root/gone', 'root/work/gone', 'root/gone/work', 'work', '', 'root/', 'root/constructor']) {
      expectSame(s, clickFolder(path), `${show(path)} is not a folder of the tree (a file, missing, or a missing segment; never its nearest ancestor)`);
    }
  });
});

describe('transition on fileClicked', () => {
  it('opens the file and makes its parent the folder for Create, from any selection', () => {
    const base = { expanded: ['root', 'root/work', 'root/lists'] };
    for (const selection of [NOTHING, inFolder('root/empty'), folderDeleted('root/empty'), onFile(LINKED), fileDeleted(LINKED), fileDeleted(COUNTER)]) {
      expectNext(loaded({ ...base, selection }), clickFile(HELLO), loaded({ ...base, selection: onFile(HELLO, 'root/work') }), `measured: clicking a file opens it, from ${show(selection)}`);
    }
  });
  it('the file already open with its own folder: the same object; with another folder: back to its parent', () => {
    const base = { expanded: ['root', 'root/work'] };
    expectSame(loaded({ ...base, selection: onFile(HELLO) }), clickFile(HELLO), 'nothing changes');
    expectNext(loaded({ ...base, selection: onFile(HELLO, 'root/lists') }), clickFile(HELLO), loaded({ ...base, selection: onFile(HELLO, 'root/work') }), 'clicking the open file makes its folder the one for Create again');
  });
  it('B14: clicking the deleted path again (recreated) stays fileDeleted, with the parent as folder', () => {
    const base = { expanded: ['root', 'root/work'] }; // hello.c exists again in TREE, as if recreated
    expectNext(loaded({ ...base, selection: fileDeleted(HELLO, 'root/lists') }), clickFile(HELLO), loaded({ ...base, selection: fileDeleted(HELLO, 'root/work') }), 'measured: typing stays lost after clicking the recreated file');
    expectSame(loaded({ ...base, selection: fileDeleted(HELLO) }), clickFile(HELLO), 'already fileDeleted with its parent: nothing changes');
  });
  it('the same name in two folders: the clicked one opens', () => {
    expectNext(loaded({ tree: TWINS, expanded: ['root', 'root/work', 'root/lists'], selection: onFile('root/work/hello.c') }), clickFile('root/lists/hello.c'),
      loaded({ tree: TWINS, expanded: ['root', 'root/work', 'root/lists'], selection: onFile('root/lists/hello.c') }), 'root/lists/hello.c is another file than root/work/hello.c');
  });
  it('is ignored for a path that is not a file in the tree', () => {
    const s = loaded({ tree: without(TREE, HELLO), expanded: ['root', 'root/work'], selection: fileDeleted(HELLO) });
    for (const path of [HELLO, 'root/work', 'root', 'root/gone/counter.c', 'root/counter.c', 'counter.c', '']) {
      expectSame(s, clickFile(path), `${show(path)} is not a file of the tree (deleted, a folder, or missing; never an ancestor's file)`);
    }
  });
});

describe('transition on createClicked and deleteClicked', () => {
  it('createClicked opens an empty create dialog of that kind, whatever is selected', () => {
    for (const selection of SELECTIONS) {
      for (const what of ['file', 'folder']) {
        expectNext(loaded({ expanded: ['root'], selection }), clickCreate(what), loaded({ expanded: ['root'], selection, dialog: creating(what, '') }), `measured: the name field is empty each time (selection ${selection.status})`);
      }
    }
  });
  it('deleteClicked opens the delete dialog, whatever is selected', () => {
    for (const selection of SELECTIONS) {
      expectNext(loaded({ expanded: ['root'], selection }), DELETE_CLICKED, loaded({ expanded: ['root'], selection, dialog: DELETING }), `the dialog asks before anything happens (selection ${selection.status})`);
    }
  });
});

describe('transition on typedName and erasedName', () => {
  const s = (name, what = 'file') => loaded({ selection: inFolder('root'), dialog: creating(what, name) });
  it('typedName appends exactly what was typed', () => {
    expectNext(s(''), typed('a.c'), s('a.c'), 'typed into the empty field');
    expectNext(s('my '), typed('file.c'), s('my file.c'), 'a second text after the first');
    expectNext(s(''), typed('  x  '), s('  x  '), 'spaces around are kept: the name is stored as typed');
    expectNext(s('', 'folder'), typed('Ünïcødé 名前'), s('Ünïcødé 名前', 'folder'), 'unicode in a folder name');
    expectNext(s('<b>'), typed('x'), s('<b>x'), 'markup is plain text');
  });
  it('typedName of nothing changes nothing', () => {
    expectSame(s('a'), typed(''), 'empty text appended');
  });
  it('erasedName drops the last code point', () => {
    expectNext(s('a.c'), ERASED, s('a.'), 'Backspace');
    expectNext(s('a'), ERASED, s(''), 'Backspace on one character');
    expectNext(s('a😀'), ERASED, s('a'), 'an emoji is one code point but two UTF-16 units: both go');
    expectNext(s('😀'), ERASED, s(''), 'an emoji alone');
    expectNext(s('caf\u00e9'), ERASED, s('caf'), 'a precomposed é is one code point');
    expectNext(s('e\u0301'), ERASED, s('e'), 'a combining accent is its own code point');
    expectNext(s('  ', 'folder'), ERASED, s(' ', 'folder'), 'a space is a character too');
  });
  it('erasedName on an empty name changes nothing', () => {
    expectSame(s(''), ERASED, 'nothing to erase');
  });
});

describe('transition on cancelled', () => {
  it('closes any dialog and changes nothing else (Cancel, Escape, click outside)', () => {
    for (const selection of SELECTIONS) {
      for (const dialog of [creating('file', 'a.c'), creating('folder', ''), DELETING]) {
        expectNext(loaded({ expanded: ['root'], selection, dialog }), CANCELLED, loaded({ expanded: ['root'], selection }), `measured: closing does nothing (${dialog.status}, selection ${selection.status})`);
      }
    }
  });
});

describe('transition on confirmed in a create dialog', () => {
  const createIn = (selection, what, name, expanded = ['root']) => loaded({ expanded, selection, dialog: creating(what, name) });
  it('creates: the new file (EMPTY_TEXT) or empty folder comes last in the folder; selection and expanded stay', () => {
    expectNext(createIn(inFolder('root/work'), 'file', 'notes.c'), CONFIRMED, loaded({ tree: withChild(TREE, 'root/work', file('notes.c', EMPTY_TEXT)), expanded: ['root'], selection: inFolder('root/work') }), 'measured: new items come last, also in a collapsed folder');
    expectNext(createIn(inFolder('root'), 'folder', 'more', ['root', 'root/work']), CONFIRMED, loaded({ tree: withChild(TREE, 'root', folder('more')), expanded: ['root', 'root/work'], selection: inFolder('root') }), 'a new folder is empty and collapsed');
    expectNext(createIn(inFolder('root/empty'), 'file', 'first.c'), CONFIRMED, loaded({ tree: withChild(TREE, 'root/empty', file('first.c')), expanded: ['root'], selection: inFolder('root/empty') }), 'the first item of an empty folder');
  });
  it('uses the folder of the selection: folder, file (maybe not the file\'s own) or fileDeleted', () => {
    expectNext(createIn(onFile(HELLO, 'root/lists'), 'file', 'b.c'), CONFIRMED, loaded({ tree: withChild(TREE, 'root/lists', file('b.c')), expanded: ['root'], selection: onFile(HELLO, 'root/lists') }), 'a folder selected after opening hello.c gets the item; hello.c stays open');
    expectNext(createIn(onFile(HELLO), 'folder', 'sub'), CONFIRMED, loaded({ tree: withChild(TREE, 'root/work', folder('sub')), expanded: ['root'], selection: onFile(HELLO) }), 'measured: opening a file makes its folder the one for Create');
    const gone = without(TREE, COUNTER);
    expectNext(loaded({ tree: gone, selection: fileDeleted(COUNTER), dialog: creating('file', 'c.c') }), CONFIRMED, loaded({ tree: withChild(gone, 'root/work', file('c.c')), selection: fileDeleted(COUNTER) }), 'after a file delete its folder still takes new items');
  });
  it('keeps the name exactly as typed: spaces, unicode, markup, case', () => {
    for (const name of [' spaced name.c ', 'Ünïcødé 名前.c', '<b>x', 'Hello.c', ' hello.c', 'hello.c.', '.hidden', 'a b']) {
      expectNext(createIn(inFolder('root/work'), 'file', name), CONFIRMED, loaded({ tree: withChild(TREE, 'root/work', file(name)), expanded: ['root'], selection: inFolder('root/work') }), `${show(name)} differs from every name in root/work, so it is created as typed`);
    }
  });
  it('the same name in another folder is created', () => {
    expectNext(createIn(inFolder('root/lists'), 'file', 'hello.c'), CONFIRMED, loaded({ tree: withChild(TREE, 'root/lists', file('hello.c')), expanded: ['root'], selection: inFolder('root/lists') }), 'measured: the same name in two folders works');
    expectNext(createIn(inFolder('root/empty'), 'folder', 'work'), CONFIRMED, loaded({ tree: withChild(TREE, 'root/empty', folder('work')), expanded: ['root'], selection: inFolder('root/empty') }), 'a folder named like one in root, inside another folder');
  });
  it('exists: a name already in that folder (file or folder alike) closes the dialog and changes nothing', () => {
    for (const [selection, what, name, why] of [
      [inFolder('root/work'), 'file', 'hello.c', 'measured: alert("File already exists.")'],
      [inFolder('root/work'), 'folder', 'hello.c', 'a folder named like a file there'],
      [inFolder('root'), 'file', 'empty', 'a file named like a folder there'],
      [inFolder('root'), 'folder', 'work', 'measured: alert("Folder already exists.")'],
      [onFile(LINKED), 'file', 'linked_list.c', 'the open file\'s own name in its folder'],
    ]) expectNext(createIn(selection, what, name), CONFIRMED, loaded({ expanded: ['root'], selection }), why);
  });
  it('nowhere: with nothing selected or the folder deleted, the dialog closes and nothing changes', () => {
    expectNext(createIn(NOTHING, 'file', 'a.c'), CONFIRMED, loaded({ expanded: ['root'], selection: NOTHING }), 'B16 gate: the page would store a.c with path "/a.c"; the model creates nothing');
    const noEmpty = without(TREE, 'root/empty');
    expectNext(loaded({ tree: noEmpty, selection: folderDeleted('root/empty'), dialog: creating('folder', 'x') }), CONFIRMED, loaded({ tree: noEmpty, selection: folderDeleted('root/empty') }), 'B14 gate: the page would put x in root with a dead path');
  });
  it('blank: an empty or all-space name is ignored, the dialog stays open', () => {
    for (const name of ['', ' ', '   ']) {
      expectSame(createIn(inFolder('root'), 'file', name), CONFIRMED, `measured: Create is disabled while the name ${show(name)} is blank`);
      expectSame(createIn(NOTHING, 'folder', name), CONFIRMED, `the button is disabled for ${show(name)} even with nothing selected`);
    }
  });
});

describe('transition on confirmed in the delete dialog', () => {
  const deleteWith = (selection, expanded = ['root', 'root/work'], tree = TREE) => loaded({ tree, expanded, selection, dialog: DELETING });
  it('with a file open: the file goes, it stays selected as fileDeleted (B14) with the same folder', () => {
    expectNext(deleteWith(onFile(HELLO)), CONFIRMED, loaded({ tree: without(TREE, HELLO), expanded: ['root', 'root/work'], selection: fileDeleted(HELLO) }), 'measured: deletes the open file');
    expectNext(deleteWith(onFile(HELLO, 'root/lists')), CONFIRMED, loaded({ tree: without(TREE, HELLO), expanded: ['root', 'root/work'], selection: fileDeleted(HELLO, 'root/lists') }), 'B15: the open file goes although root/lists was picked last');
    expectNext(deleteWith(onFile(LINKED)), CONFIRMED, loaded({ tree: without(TREE, LINKED), expanded: ['root', 'root/work'], selection: fileDeleted(LINKED) }), 'the only file of lists: an empty folder stays');
    const inRoot = root(file('a.c', 'A'), folder('work'));
    expectNext(deleteWith(onFile('root/a.c'), ['root'], inRoot), CONFIRMED, loaded({ tree: root(folder('work')), expanded: ['root'], selection: fileDeleted('root/a.c', 'root') }), 'a file right in root');
  });
  it('the same name in two folders: only the open one goes', () => {
    expectNext(deleteWith(onFile('root/lists/hello.c'), ['root', 'root/lists'], TWINS), CONFIRMED, loaded({ tree: without(TWINS, 'root/lists/hello.c'), expanded: ['root', 'root/lists'], selection: fileDeleted('root/lists/hello.c') }), 'root/work/hello.c is another file');
  });
  it('with a folder other than root selected: it goes with all it holds and leaves expanded; folderDeleted (B14)', () => {
    expectNext(deleteWith(inFolder('root/work')), CONFIRMED, loaded({ tree: without(TREE, 'root/work'), expanded: ['root'], selection: folderDeleted('root/work') }), 'measured: deletes the selected folder with its files');
    const tree = root(folder('work', folder('inner', file('deep.c', 'D'))), folder('workshop', folder('inner')));
    const expanded = ['root', 'root/work', 'root/work/inner', 'root/workshop', 'root/workshop/inner'];
    expectNext(deleteWith(inFolder('root/work'), expanded, tree), CONFIRMED, loaded({ tree: root(folder('workshop', folder('inner'))), expanded: ['root', 'root/workshop', 'root/workshop/inner'], selection: folderDeleted('root/work') }),
      'root/work and root/work/inner leave expanded; root/workshop is not below root/work');
    expectNext(deleteWith(inFolder('root/empty'), ['root']), CONFIRMED, loaded({ tree: without(TREE, 'root/empty'), expanded: ['root'], selection: folderDeleted('root/empty') }), 'an empty, collapsed folder');
  });
  it('with root, nothing, fileDeleted or folderDeleted: the dialog closes and nothing else changes', () => {
    const noHello = without(TREE, HELLO);
    const noWork = without(TREE, 'root/work');
    for (const [selection, tree, why] of [
      [inFolder('root'), TREE, 'measured: root cannot be deleted'],
      [NOTHING, TREE, 'measured: with nothing selected nothing happens'],
      [fileDeleted(HELLO), noHello, 'B14 gate: the page would delete root/work with every file in it'],
      [folderDeleted('root/work'), noWork, 'B14 gate: the page would delete root, the parent'],
    ]) expectNext(deleteWith(selection, ['root'], tree), CONFIRMED, loaded({ tree, expanded: ['root'], selection }), why);
  });
});

describe('transition on edited', () => {
  it('with a file open: replaces its text', () => {
    expectNext(loaded({ expanded: ['root', 'root/work'], selection: onFile(HELLO) }), edited('H2'), loaded({ tree: withText(TREE, HELLO, 'H2'), expanded: ['root', 'root/work'], selection: onFile(HELLO) }), 'the whole text of the open file is replaced');
    expectNext(loaded({ selection: onFile(HELLO, 'root/lists') }), edited(''), loaded({ tree: withText(TREE, HELLO, ''), selection: onFile(HELLO, 'root/lists') }), 'the open file is edited whatever folder was picked since');
    expectNext(loaded({ tree: TWINS, selection: onFile('root/lists/hello.c') }), edited('L2'), loaded({ tree: withText(TWINS, 'root/lists/hello.c', 'L2'), selection: onFile('root/lists/hello.c') }), 'measured: each hello.c keeps its own text');
  });
  it('the same text changes nothing', () => {
    expectSame(loaded({ selection: onFile(HELLO) }), edited('H'), 'hello.c already holds H');
  });
  it('is ignored unless a file is open', () => {
    expectSame(loaded({ selection: NOTHING }), edited('X'), 'B18 gate: no file open');
    expectSame(loaded({ selection: inFolder('root/work') }), edited('X'), 'B18 gate: only a folder selected');
    expectSame(loaded({ tree: withChild(without(TREE, HELLO), 'root/work', file('hello.c')), selection: fileDeleted(HELLO) }), edited('X'), 'B14: typing after the delete is lost, even into the recreated file');
    expectSame(loaded({ tree: without(TREE, 'root/work'), selection: folderDeleted('root/work') }), edited('X'), 'no file is open after a folder delete');
  });
});
