// Unit tests for filesStorage.ts: what localStorage holds of the file tree
// while it is full, one file manager event at a time.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ROOMY, savedTrees, transition } from './filesStorage.ts';
import { EMPTY_TEXT, transition as filesTransition } from './filesWatch.ts';
import { deepFreeze, TREE, withChild, file, without, withText } from './filesWatchTestKit.mjs';

const after = (state, ...events) => deepFreeze(events.reduce(filesTransition, state));
const loaded = after({ status: 'unloaded' }, { type: 'loaded', tree: TREE }, { type: 'folderClicked', path: 'root' }, { type: 'folderClicked', path: 'root/work' });
const helloOpen = after(loaded, { type: 'fileClicked', path: 'root/work/hello.c' });
const deleting = after(helloOpen, { type: 'deleteClicked' });
const creating = (name) => after(helloOpen, { type: 'createClicked', what: 'file' }, { type: 'typedName', text: name });
const CONFIRMED = { type: 'confirmed' };
const edited = (text) => ({ type: 'edited', text });

/** The storage after `event` in `before`, when the page then holds `stored`. */
const work = (state, before, event, stored) => transition(state, { type: 'worked', event, before, after: filesTransition(before, event), stored });
const full = (lastStored) => deepFreeze({ status: 'full', lastStored });
const freed = (lastStored) => deepFreeze({ status: 'freed', lastStored });

const newFile = withChild(TREE, 'root/work', file('n.c'));
const noHello = without(TREE, 'root/work/hello.c');
const rewritten = withText(TREE, 'root/work/hello.c', 'NEW');
const emptied = withText(TREE, 'root/work/hello.c', EMPTY_TEXT);

test('filling and freeing', () => {
  assert.deepEqual(transition(ROOMY, { type: 'filled', tree: TREE }), full(TREE), 'filled while roomy: the tree is what is stored');
  assert.deepEqual(transition(freed(TREE), { type: 'filled', tree: newFile }), full(TREE), 'filled again before any save: still the tree stored last, not the page\'s');
  const state = full(TREE);
  assert.equal(transition(state, { type: 'filled', tree: newFile }), state, 'filled while full: nothing changes');
  assert.deepEqual(transition(state, { type: 'freed' }), freed(TREE), 'freed: the stored tree stays until the next save');
  assert.equal(transition(ROOMY, { type: 'freed' }), ROOMY, 'freed while roomy: nothing changes');
});

test('the trees saved for one event', () => {
  const saved = (before, event) => savedTrees(event, before, filesTransition(before, event));
  assert.deepEqual(saved(creating('n.c'), CONFIRMED), [newFile], 'a created file is saved');
  assert.deepEqual(saved(creating('hello.c'), CONFIRMED), [TREE], 'a refused duplicate saves the same tree');
  assert.deepEqual(saved(creating('  '), CONFIRMED), [], 'Create is disabled for a blank name: no save');
  assert.deepEqual(saved(helloOpen, edited('NEW')), [emptied, rewritten], 'a program written over a text is saved emptied first, then written');
  const emptyOpen = after({ status: 'unloaded' }, { type: 'loaded', tree: emptied }, { type: 'fileClicked', path: 'root/work/hello.c' });
  assert.deepEqual(saved(emptyOpen, edited('NEW')), [rewritten], 'a program written into an empty file is saved once');
  assert.deepEqual(saved(helloOpen, { type: 'folderClicked', path: 'root/lists' }), [], 'clicking a folder saves nothing');
  assert.deepEqual(saved(helloOpen, { type: 'shellRan', tree: newFile, removed: null }), [newFile], 'a console command that changes the tree saves it');
});

test('while full, a delete with nothing unsaved must be stored, whatever the page holds', () => {
  assert.deepEqual(work(full(TREE), deleting, CONFIRMED, TREE), full(noHello), 'delete, nothing unsaved, page still holds the old tree: the shorter tree is expected');
  assert.deepEqual(work(full(TREE), deleting, CONFIRMED, null), full(noHello), 'delete, nothing unsaved, storage unreadable: the shorter tree is expected');
});

test('while full, other saves count only when the page stored them', () => {
  const stale = full(without(TREE, 'root/lists/linked_list.c'));
  assert.equal(work(stale, deleting, CONFIRMED, stale.lastStored), stale, 'delete with unsaved work that did not fit: the last stored tree stays');
  assert.deepEqual(work(stale, deleting, CONFIRMED, noHello), full(noHello), 'delete with unsaved work that fitted: the new tree');
  const state = full(TREE);
  assert.equal(work(state, creating('n.c'), CONFIRMED, TREE), state, 'a created file that did not fit: the last stored tree stays');
  assert.deepEqual(work(state, creating('n.c'), CONFIRMED, newFile), full(newFile), 'a created file that fitted: the new tree');
  assert.deepEqual(work(state, helloOpen, edited('NEW'), emptied), full(emptied), 'only the emptied file fitted: stored empty (B20)');
  assert.deepEqual(work(state, helloOpen, edited('NEW'), rewritten), full(rewritten), 'a program that fitted: the new tree');
  assert.equal(work(state, helloOpen, edited('NEW'), noHello), state, 'the page stores a tree it never saved: not followed, so storedProblem reports it');
});

test('once freed, the next save stores everything', () => {
  const state = freed(TREE);
  assert.equal(work(state, creating('n.c'), CONFIRMED, TREE), ROOMY, 'a created file ends it');
  assert.equal(work(state, helloOpen, edited('NEW'), TREE), ROOMY, 'an edit ends it');
  assert.equal(work(state, helloOpen, { type: 'folderClicked', path: 'root/lists' }, TREE), state, 'a folder click saves nothing: still the last stored tree');
  assert.equal(work(ROOMY, creating('n.c'), CONFIRMED, TREE), ROOMY, 'roomy storage stays roomy');
});
