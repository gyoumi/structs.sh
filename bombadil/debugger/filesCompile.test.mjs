// Unit tests for filesCompile.ts: the last Compile clicked on a valid
// program, until its gcc line shows or something overtakes it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NO_COMPILE, transition } from './filesCompile.ts';

const pending = Object.freeze({ status: 'pending', id: 2, name: 'hello.c' });
const started = Object.freeze({ status: 'started', id: 2, name: 'hello.c' });
const shown = (...names) => ({ type: 'consoleShown', names });

test('a Compile click', () => {
  assert.deepEqual(transition(NO_COMPILE, { type: 'clicked', id: 2, name: 'hello.c' }), pending, 'on a valid program: pending');
  assert.equal(transition(pending, { type: 'clicked', id: 3, name: null }), NO_COMPILE, 'with no valid program open: nothing is expected any more');
  assert.deepEqual(transition(started, { type: 'clicked', id: 3, name: 'a.c' }), { status: 'pending', id: 3, name: 'a.c' }, 'a newer click replaces a started compile');
  assert.equal(transition(pending, { type: 'clicked', id: 2, name: 'a.c' }), pending, 'an id that is not newer is ignored');
});

test('a file click or a delete overtakes only a pending compile', () => {
  assert.equal(transition(pending, { type: 'overtaken' }), NO_COMPILE, 'pending: nothing is expected any more');
  assert.equal(transition(started, { type: 'overtaken' }), started, 'started: nothing changes');
  assert.equal(transition(NO_COMPILE, { type: 'overtaken' }), NO_COMPILE, 'none: nothing changes');
});

test('the console\'s gcc lines', () => {
  assert.equal(transition(pending, shown()), pending, 'no gcc line yet: still pending');
  assert.deepEqual(transition(pending, shown('hello.c')), started, 'the line names the compiled file: started');
  assert.deepEqual(transition(pending, shown('main.c', 'hello.c')), started, 'one of the lines names it: started');
  assert.deepEqual(transition(pending, shown('main.c')), { status: 'misnamed', id: 2, name: 'hello.c', shown: ['main.c'] }, 'the line names another file only: misnamed');
  assert.equal(transition(started, shown('main.c')), started, 'a line after the start (another file opened, B3): nothing changes');
  assert.equal(transition(NO_COMPILE, shown('main.c')), NO_COMPILE, 'nothing compiled: nothing changes');
});
