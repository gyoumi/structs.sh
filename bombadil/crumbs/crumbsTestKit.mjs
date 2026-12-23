// Helpers shared by the crumbs unit tests (3a.1): frozen inputs, the e2e
// fixture crumbs each reply serves, and the reply names the contract lists.
// The fixtures are imported from e2e/support so the replies are checked against
// the crumbs the e2e suite already knows, not against a copy.
import assert from 'node:assert/strict';
import { CRUMBS_12 } from '../../e2e/support/crumbs-fixtures.ts';
import { DRIFT_26 } from '../../e2e/support/crumbs-list-fixtures.ts';
import { BUBBLE_21, INSERTION_22 } from '../../e2e/support/crumbs-sorting-fixtures.ts';
import { AVL_23, FORCED_24, UPSET_25 } from '../../e2e/support/crumbs-tree-fixtures.ts';

export const show = (value) => (value === undefined ? 'undefined' : JSON.stringify(value));
export const deepFreeze = (value) => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};
/** A plain deep copy, so a frozen fixture can be changed in a test. */
export const copy = (value) => JSON.parse(JSON.stringify(value));

/** Each dated crumb reply and the fixture crumb it serves (plus a date). */
export const FIXTURE_OF = {
  quicksort: CRUMBS_12.crumb,
  bubble: BUBBLE_21.crumb,
  insertion: INSERTION_22.crumb,
  avl: AVL_23.crumb,
  'forced-order': FORCED_24.crumb,
  upset: UPSET_25.crumb,
  'index-drift': DRIFT_26.crumb,
};
export const DATED = Object.keys(FIXTURE_OF);
export const CRUMB_NAMES = [...DATED, 'undated'];
/** Failed statuses and the notice each must show; none logs. */
export const FAILED = {
  'status-404': [404, 'unavailable'],
  'status-502': [502, 'unreachable'],
  'status-503': [503, 'unreachable'],
  'status-504': [504, 'unreachable'],
  'status-400': [400, 'error'],
  'status-429': [429, 'error'],
  'status-500': [500, 'error'],
};
/** 200 replies with no crumb: the `error` notice, and one console.error. */
export const BROKEN = [
  'html', 'empty', 'cut-off', 'null-body', 'list-body', 'unknown-template', 'no-values', 'empty-values',
  'text-value', 'fixed-outside', 'no-goal', 'bubble-no-passes', 'not-a-tree', 'other-tree-keys',
  'drift-with-values', 'blank-date', 'number-date',
];
export const ALL_NAMES = [...CRUMB_NAMES, ...Object.keys(FAILED), ...BROKEN];

export const NOTICE_TEXT = {
  unavailable: 'Today’s crumb isn’t ready yet. Check back soon.',
  unreachable: 'Can’t reach the crumbs server right now. Check your connection and try again.',
  error: 'Couldn’t load today’s crumb. Try again in a moment.',
};

/** Whether `value` holds a key `key` anywhere inside it. */
export const hasKeyDeep = (value, key) =>
  value !== null && typeof value === 'object' &&
  (Object.hasOwn(value, key) || Object.values(value).some((inner) => hasKeyDeep(inner, key)));

/** `fn(...args)` on deep-frozen args returns the first argument itself. */
export function expectSame(name, fn, args, why) {
  const frozen = args.map(deepFreeze);
  const actual = fn(...frozen);
  assert.equal(actual, frozen[0], `${name}(${frozen.map(show).join(', ')}) should return its first argument, the same object, because ${why}; got ${show(actual)}${actual === frozen[0] ? '' : ' (a different object)'}`);
}
/** `fn(...args)` on deep-frozen args deep-equals `expected`. */
export function expectCall(name, fn, args, expected, why) {
  const frozen = args.map(deepFreeze);
  const actual = fn(...frozen);
  assert.deepEqual(actual, expected, `${name}(${frozen.map(show).join(', ')}) should be ${show(expected)} because ${why}; got ${show(actual)}`);
  return actual;
}
