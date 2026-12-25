import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import type { DrawnLists } from '../Lists/drawLists';
import { type Recorded, recorded, stepAtMarker } from '../Trees/__tests__/treesTestKit';
import { ProgramParser } from './programParser';

// A list node's label (docs/structs-compiler.md, sections 12, 17 & 18): ?? only
// for a value never written, 0 for an int 0 that was, and a char written as in
// C ('\0', 'a'). Recorded for real; parsed through ProgramParser with each
// struct's default annotation.

const SOURCE = `#include <stdlib.h>
struct node { int value; struct node *next; };
struct cnode { char c; struct cnode *next; };
int main(void) {
    struct node *unset = malloc(sizeof *unset);
    unset->next = NULL;
    struct node *zero = malloc(sizeof *zero);
    zero->value = 0;
    zero->next = unset;
    struct cnode *nul = malloc(sizeof *nul);
    nul->c = '\\0';
    nul->next = NULL;
    struct cnode *letter = malloc(sizeof *letter);
    letter->c = 'a';
    letter->next = nul;
    return 0; // @labels
}
`;

describe('list labels, on a recording of zeros and a value never written', () => {
  let program: Recorded;
  beforeAll(async () => {
    program = await recorded('zeros_list.c', SOURCE);
  }, CLANG_TIMEOUT);

  it.each([
    ['unset', 'struct node whose value is never written (only next is)', '??'],
    ['zero', 'struct node with zero->value = 0', '0'],
    ['nul', "struct cnode with nul->c = '\\0'", "'\\0'"],
    ['letter', "struct cnode with letter->c = 'a'", "'a'"],
  ])('%s: %s is labelled %s', (variable, what, expected) => {
    const state = stepAtMarker(program, SOURCE, 'labels');
    const graph = new ProgramParser().parseState(state, program.annotation) as
      | { lists?: DrawnLists }
      | undefined;
    const pointer = state.variables[variable]?.value;
    const labels = (graph?.lists?.nodes ?? [])
      .map((node) => `${node.key}: ${node.label}`)
      .join(', ');
    expect(
      graph?.lists?.nodes.find((node) => node.key === pointer)?.label,
      `zeros_list.c at @labels, the ${what} (${variable} = ${String(pointer)}): its label in lists. Every node drawn: ${labels || 'none'}`
    ).toBe(expected);
  });
});
