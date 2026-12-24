import { beforeAll, describe, expect, it } from 'vitest';
import { CLANG_TIMEOUT } from '@/Services/debugger/wasm/__tests__/recordingTestKit';
import { type Recorded, recorded, stepAtMarker } from '../Trees/__tests__/treesTestKit';
import { LinkedListParser } from './linkedListParser';

// A list node's label (docs/structs-compiler.md, section 12): ?? only for a
// value never written, 0 for a 0 that was, and a char as its number, so '\0'
// is 0. Recorded for real; the annotation is each struct's default, as the
// store has it.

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
    ['nul', "struct cnode with nul->c = '\\0'", '0'],
    ['letter', "struct cnode with letter->c = 'a'", '97'],
  ])('%s: %s is labelled %s', (variable, what, expected) => {
    const state = stepAtMarker(program, SOURCE, 'labels');
    const graph = new LinkedListParser().parseState(state, program.annotation);
    const pointer = state.variables[variable]?.value;
    const labels = (graph?.nodes ?? []).map((node) => `${node.uid}: ${node.label}`).join(', ');
    expect(
      graph?.nodes.find((node) => node.uid === pointer)?.label,
      `zeros_list.c at @labels, the ${what} (${variable} = ${String(pointer)}): its label. Every node drawn: ${labels || 'none'}`
    ).toBe(expected);
  });
});
