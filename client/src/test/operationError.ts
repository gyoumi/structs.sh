import { expect } from 'vitest';
import type { VisualiserSnapshot } from '@/visualiser/sessionSnapshot';

// Checking a refused command ("Where a refusal shows, on every page" in 11c, section 28 of docs/structs-compiler.md):
// it changes `operationError`, and nothing else the page shows.

/** The snapshot without `operationError`, the one field a refusal changes. */
export const snapshotWithoutError = (snapshot: VisualiserSnapshot) =>
  Object.fromEntries(Object.entries(snapshot).filter(([key]) => key !== 'operationError')) as Omit<
    VisualiserSnapshot,
    'operationError'
  >;

/** `operationError` once `command` was refused with `message`, whichever error it is. */
export const shownError = (command: string, message: string) => ({
  status: 'shown',
  id: expect.any(Number) as number,
  command,
  message,
});
