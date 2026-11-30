import type { HeapOp, HeapOrder, HeapStep } from '@/Services/challenges/challenges';
import { insertCodeSnippet, popCodeSnippet, rebuildCodeSnippet } from './codeSnippets';

type OpKind = HeapOp['kind'];

export type LastComparison = 'none' | 'swapped' | 'stopped';

export const snippetFor = (kind: OpKind, order: HeapOrder): string => {
  if (kind === 'insert') return insertCodeSnippet(order);
  if (kind === 'pop') return popCodeSnippet(order);
  return rebuildCodeSnippet(order);
};

const lineNumberOf = (snippet: string, statement: string, find: 'first' | 'last'): number => {
  const lines = snippet.split('\n');
  const has = (line: string) => line.includes(statement);
  const index = find === 'first' ? lines.findIndex(has) : lines.findLastIndex(has);
  if (index === -1) throw new Error(`No line of this snippet contains "${statement}":\n${snippet}`);
  return index + 1;
};

const firstLineWith = (snippet: string, statement: string): number =>
  lineNumberOf(snippet, statement, 'first');

const lastLineWith = (snippet: string, statement: string): number =>
  lineNumberOf(snippet, statement, 'last');

const INSERT = insertCodeSnippet('max');
const POP = popCodeSnippet('max');
const REBUILD = rebuildCodeSnippet('max');

const siftUpEndLine = (snippet: string, lastComparison: LastComparison): number =>
  firstLineWith(snippet, lastComparison === 'stopped' ? 'break;' : 'while (i > 0)');

const rebuildLine = (step: HeapStep, lastComparison: LastComparison): number => {
  switch (step.kind) {
    case 'startRebuild':
      return firstLineWith(REBUILD, 'h->size = 0;');
    case 'append':
      return firstLineWith(REBUILD, 'h->a[i] = old[k];');
    case 'compareParent':
      return firstLineWith(REBUILD, 'if (h->a[i]');
    case 'swap':
      return firstLineWith(REBUILD, 'swap(&h->a[i]');
    case 'reinserted':
      return siftUpEndLine(REBUILD, lastComparison);
    default:
      return REBUILD.split('\n').length;
  }
};

/**
 * The 1-indexed line of `snippetFor(kind, order)` that `step` runs, the same for either order.
 * `lastComparison` says whether the last comparison since the key was appended swapped.
 */
export const lineForStep = (
  kind: OpKind,
  step: HeapStep,
  lastComparison: LastComparison
): number => {
  if (kind === 'rebuild') return rebuildLine(step, lastComparison);
  switch (step.kind) {
    case 'heapFull':
      return firstLineWith(INSERT, 'return;');
    case 'empty':
      return firstLineWith(POP, 'return -1;');
    case 'takeRoot':
      return firstLineWith(POP, 'int root = h->a[0];');
    case 'append':
      return firstLineWith(INSERT, 'h->a[i] = key;');
    case 'poppedLast':
      return firstLineWith(POP, 'return root;');
    case 'compareParent':
      return firstLineWith(INSERT, 'if (h->a[i]');
    case 'moveLastToRoot':
      return firstLineWith(POP, 'h->a[0] = h->a[h->size];');
    case 'compareChildren':
      return firstLineWith(POP, 'if (h->a[best]');
    case 'swap':
      return firstLineWith(kind === 'pop' ? POP : INSERT, 'swap(&h->a[i]');
    case 'settled':
    default:
      return kind === 'pop'
        ? lastLineWith(POP, 'return root;')
        : siftUpEndLine(INSERT, lastComparison);
  }
};
