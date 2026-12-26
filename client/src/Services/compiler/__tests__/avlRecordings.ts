import { FUNCTIONS, recordingsIn, type Recording } from './pageRecordings';

// The AVL page's own steps, 69 recordings made as the BST page's were
// (./pageRecordings.ts). Some have operations to run before the recorded one.

export const AVL_RECORDINGS_DIR = 'visualiser-steps/avl-trees';
export const AVL_RECORDING_COUNT = 69;

export type PageOperation = { command: string; args: number[] };

export type AvlRecording = Recording & {
  case: { data: number[]; before: PageOperation[]; operation: PageOperation };
  played: { ended: { drawing: { nodes: string; edges: string } } };
};

const avl = recordingsIn<Omit<AvlRecording, 'name'>>(AVL_RECORDINGS_DIR);

export const AVL_FILES = avl.files;

export const AVL_RECORDINGS: AvlRecording[] = avl.recordings;

/** `insert(5)`, with avl.c's name for the page's command. */
export const describeOperation = ({ command, args }: PageOperation) =>
  `${FUNCTIONS[command]}(${args.join(', ')})`;

/** What a recording runs, for messages: "delete(3) on [30,20] after insert(10), insert(5)". */
export const describeRecording = ({ case: { data, before, operation } }: AvlRecording) =>
  `${describeOperation(operation)} on [${data}]${
    before.length === 0 ? '' : ` after ${before.map(describeOperation).join(', ')}`
  }`;
