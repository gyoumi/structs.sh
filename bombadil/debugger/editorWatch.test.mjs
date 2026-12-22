import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NO_FILE, transition } from './editorWatch.ts';

const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};
const call = (state, event) => `transition(${show(state)}, ${show(event)})`;

/** Frozen state and event: the reducer must never mutate its inputs. */
const expectNext = (state, event, expected, why) => {
  const [s, e] = [deepFreeze(state), deepFreeze(event)];
  const actual = transition(s, e);
  assert.deepEqual(actual, expected, `${call(s, e)} should be ${show(expected)} because ${why}; got ${show(actual)}`);
  return actual;
};
/** Ignored events return the very same state object, not a copy. */
const expectSame = (state, event, why) => {
  const [s, e] = [deepFreeze(state), deepFreeze(event)];
  const actual = transition(s, e);
  assert.equal(actual, s, `${call(s, e)} should return the same state object because ${why}; got ${show(actual)}${actual === s ? '' : ' (a different object)'}`);
  return actual;
};

const noFile = () => ({ status: 'noFile' });
const open = (name = 'counter.c', undoable = 0) => ({ status: 'open', name, undoable });
const opened = (name) => ({ type: 'fileOpened', name });
const CLOSED = { type: 'fileClosed' };
const EDITED = { type: 'edited' };
const TYPED = { type: 'typed' };
const UNDONE = { type: 'undone' };

describe('NO_FILE', () => {
  it('is the noFile state', () => {
    assert.deepEqual(NO_FILE, noFile(), `NO_FILE should be {"status":"noFile"}; got ${show(NO_FILE)}`);
  });
});

describe('transition from noFile', () => {
  it('opens a file with nothing to undo', () => {
    expectNext(noFile(), opened('counter.c'), open('counter.c', 0), 'the file load is not one of our edits');
  });
  it('ignores close, edits, typing and undo', () => {
    for (const [event, why] of [
      [CLOSED, 'already no file'],
      [EDITED, 'nothing is saved with no file open'],
      [TYPED, 'nothing is saved with no file open'],
      [UNDONE, 'there is nothing of ours to undo'],
    ]) expectSame(noFile(), event, why);
  });
});

describe('transition from open', () => {
  it('another file resets the budget; the same file changes nothing', () => {
    expectNext(open('counter.c', 3), opened('hello.c'), open('hello.c', 0), 'undoing in hello.c could reach counter.c (B4)');
    expectNext(open('counter.c', 0), opened('hello.c'), open('hello.c', 0), 'a switch with nothing to undo');
    expectSame(open('counter.c', 3), opened('counter.c'), 'reopening the open file keeps its edits');
    expectSame(open('counter.c', 0), opened('counter.c'), 'reopening the open file');
  });
  it('closing leaves no file', () => {
    expectNext(open('counter.c', 2), CLOSED, noFile(), 'the onboarding restart clears the selected file');
    expectNext(open('counter.c', 0), CLOSED, noFile(), 'closing with nothing to undo');
  });
  it('edited adds one undoable edit', () => {
    expectNext(open('counter.c', 0), EDITED, open('counter.c', 1), '0 + 1');
    expectNext(open('counter.c', 4), EDITED, open('counter.c', 5), '4 + 1');
  });
  it('typed never adds to the budget', () => {
    expectSame(open('counter.c', 0), TYPED, 'typing may merge with the file load in one undo group');
    expectSame(open('counter.c', 2), TYPED, 'typing may merge into an earlier undo group');
  });
  it('undone takes one away, never below 0', () => {
    expectNext(open('counter.c', 2), UNDONE, open('counter.c', 1), '2 - 1');
    expectNext(open('counter.c', 1), UNDONE, open('counter.c', 0), '1 - 1');
    expectNext(open('counter.c', 0), UNDONE, open('counter.c', 0), 'the budget never goes below 0');
  });
});

describe('transition sequences', () => {
  it('counts our own edits per file and never lets undo run past them', () => {
    let s = expectNext(NO_FILE, opened('counter.c'), open('counter.c', 0), 'open counter.c');
    s = expectNext(s, EDITED, open('counter.c', 1), 'first edit');
    s = expectSame(s, TYPED, 'typing is not counted');
    s = expectNext(s, EDITED, open('counter.c', 2), 'second edit');
    s = expectNext(s, UNDONE, open('counter.c', 1), 'undo one');
    s = expectNext(s, UNDONE, open('counter.c', 0), 'undo the other');
    s = expectNext(s, UNDONE, open('counter.c', 0), 'an extra undo stays at 0');
    s = expectNext(s, EDITED, open('counter.c', 1), 'edit again');
    s = expectNext(s, opened('bst.c'), open('bst.c', 0), 'switching drops counter.c\'s edits');
    s = expectNext(s, CLOSED, noFile(), 'onboarding restart');
    s = expectSame(s, EDITED, 'an edit with no file open is ignored');
    expectNext(s, opened('bst.c'), open('bst.c', 0), 'reopening after a close starts at 0');
  });
});
