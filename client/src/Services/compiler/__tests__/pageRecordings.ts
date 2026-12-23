import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { WrittenStep } from './treeStepsTestKit';

// The BST page's own steps: the 63 recordings in
// e2e/fixtures/visualiser-steps/binary-search-trees, made from the production
// page by e2e/record/visualiser-steps.spec.ts (each file's `about` says how).

// A path, not `new URL(..., import.meta.url)`, which Vite rewrites for jsdom tests.
export const fixture = (path: string) =>
  resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../e2e/fixtures', path);

export const RECORDINGS_DIR = 'visualiser-steps/binary-search-trees';
export const RECORDING_COUNT = 63;

/** The page's command names, as its recordings use them, and bst.c's functions. */
export const FUNCTIONS: Record<string, string> = {
  insert: 'insert',
  delete: 'delete',
  rotateLeft: 'rotate_left',
  rotateRight: 'rotate_right',
  inorderTraversal: 'inorder_traversal',
  preorderTraversal: 'preorder_traversal',
  postorderTraversal: 'postorder_traversal',
};

type RecordedStep = { line: number | null; drawing: { nodes: string; edges: string } };

export type Recording = {
  name: string;
  case: { data: number[]; before: unknown[]; operation: { command: string; args: number[] } };
  played: { steps: RecordedStep[] };
};

export const FILES = readdirSync(fixture(RECORDINGS_DIR)).filter((file) => file.endsWith('.json'));

export const RECORDINGS: Recording[] = FILES.map((file) => ({
  name: file.replace(/\.json$/, ''),
  ...JSON.parse(readFileSync(fixture(`${RECORDINGS_DIR}/${file}`), 'utf8')),
}));

export const writtenRecording = (recording: Recording): WrittenStep[] =>
  recording.played.steps.map(({ line, drawing }) => ({
    line,
    nodes: drawing.nodes,
    edges: drawing.edges,
  }));
