import { readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { WrittenStep } from './treeStepsTestKit';

// The visualiser pages' own steps, made from the production pages by
// e2e/record/visualiser-steps.spec.ts (each file's `about` says how): the BST
// page's 63 recordings in e2e/fixtures/visualiser-steps/binary-search-trees
// here, the linked list page's in ./listStepsTestKit.ts.

// A path, not `new URL(..., import.meta.url)`, which Vite rewrites for jsdom tests.
export const fixture = (path: string) =>
  resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../e2e/fixtures', path);

/** The .json files in e2e/fixtures/`dir`, and each one read, named after its file. */
export const recordingsIn = <T>(dir: string) => {
  const files = readdirSync(fixture(dir)).filter((file) => file.endsWith('.json'));
  const recordings: (T & { name: string })[] = files.map((file) => ({
    name: file.replace(/\.json$/, ''),
    ...JSON.parse(readFileSync(fixture(`${dir}/${file}`), 'utf8')),
  }));
  return { files, recordings };
};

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

const bstRecordings = recordingsIn<Omit<Recording, 'name'>>(RECORDINGS_DIR);

export const FILES = bstRecordings.files;

export const RECORDINGS: Recording[] = bstRecordings.recordings;

export const writtenRecording = (recording: Recording): WrittenStep[] =>
  recording.played.steps.map(({ line, drawing }) => ({
    line,
    nodes: drawing.nodes,
    edges: drawing.edges,
  }));
