// annotatePrograms.ts: the programs the Configure spec opens (2c.3), with the
// types the Types section must list, in order. annotate.c is copied exactly
// from the contract's source; the other four are the e2e programs. A type can
// be a list when it has a value and a next field. functionAtLine and frameAtLine
// name the C function a line is in, from its signature to its closing brace, so
// stack choices can be kept per function (B38); null outside any function.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { ANNOTATE_TYPES, expectCall, ITEM, load, NODE, PAIR, show } from './configTestKit.mjs';

const { ANNOTATE_PROGRAMS, ANNOTATE_SOURCE, SETTLED_LINE, canBeList, frameAtLine, functionAtLine } = await load('./annotatePrograms.ts');

/** The contract's annotate.c: 52 lines and a final newline, this sha256. */
const ANNOTATE_SHA256 = '261beb472dc3514de626552f900354a6885125224ac0aee5538c137c12d90a71';
const e2eSource = (name) => readFileSync(new URL(`../../e2e/programs/${name}`, import.meta.url), 'utf8');
const LIST_NODE = { name: 'struct node', values: ['int value', 'struct node * next'], nexts: ['struct node * next'] };
const BST_NODE = { name: 'struct node', values: ['int value', 'struct node * left', 'struct node * right'], nexts: ['struct node * left', 'struct node * right'] };

describe('ANNOTATE_SOURCE', () => {
  const lines = ANNOTATE_SOURCE.split('\n');
  it('is annotate.c exactly as the contract gives it', () => {
    const hash = createHash('sha256').update(ANNOTATE_SOURCE).digest('hex');
    assert.equal(hash, ANNOTATE_SHA256, `ANNOTATE_SOURCE should be the contract's annotate.c byte for byte (sha256 ${ANNOTATE_SHA256}); got sha256 ${hash} for ${show(ANNOTATE_SOURCE.slice(0, 80))}...`);
  });
  it('has the lines the step facts name', () => {
    const at = (line) => lines[line - 1];
    const facts = [
      [3, 'struct item {'], [10, 'struct node {'], [15, 'struct pair {'], [21, '    struct item *n = malloc(sizeof(struct item));'],
      [30, '    int count = 3;'], [32, '    struct item *list = add(add(add(NULL, 30), 20), 10);'], [34, '    struct node *solo = malloc(sizeof(struct node));'],
      [36, '    int *num = &count;'], [37, '    count = 4;'], [41, '    count = 6;'], [51, '    return 0;'], [52, '}'],
    ];
    for (const [line, text] of facts) assert.equal(at(line), text, `annotate.c line ${line} should be ${show(text)}; got ${show(at(line))}`);
    assert.equal(lines.length, 53, `annotate.c should have 52 lines and a final newline (53 parts split at newlines); got ${lines.length}`);
  });
});

describe('SETTLED_LINE', () => {
  it('is 37: from there on the heap no longer changes', () => {
    assert.equal(SETTLED_LINE, 37, `SETTLED_LINE should be 37, as the contract sets it; got ${show(SETTLED_LINE)}`);
    assert.equal(ANNOTATE_SOURCE.split('\n')[SETTLED_LINE - 1], '    count = 4;', 'SETTLED_LINE should name `count = 4;` in annotate.c');
  });
});

describe('ANNOTATE_PROGRAMS', () => {
  it('holds exactly the five programs this spec opens', () => {
    const names = Object.keys(ANNOTATE_PROGRAMS).sort();
    const expected = ['annotate.c', 'bst.c', 'delete.c', 'functions.c', 'linked_list.c'];
    assert.deepEqual(names, expected, `ANNOTATE_PROGRAMS should name ${show(expected)}; got ${show(names)}`);
  });
  it('annotate.c: its source and the types item, pair, node in that order', () => {
    const program = ANNOTATE_PROGRAMS['annotate.c'];
    assert.equal(program.source, ANNOTATE_SOURCE, 'annotate.c should carry ANNOTATE_SOURCE');
    assert.deepEqual(program.types, ANNOTATE_TYPES, `annotate.c types should be ${show(ANNOTATE_TYPES)}: measured order; values are every basic, struct or pointer field, nexts the self pointers; pair has no list annotation so its selects are none; got ${show(program.types)}`);
  });
  it('the e2e programs: their source as in e2e/programs and their types', () => {
    const cases = [
      ['linked_list.c', [LIST_NODE], 'struct node { int value; struct node *next; }'],
      ['delete.c', [LIST_NODE], 'the same struct node as linked_list.c'],
      ['bst.c', [BST_NODE], 'struct node { int value; left; right }: both pointers are nexts'],
      ['functions.c', [], 'only ints: no struct to list'],
    ];
    for (const [name, types, why] of cases) {
      const program = ANNOTATE_PROGRAMS[name];
      assert.ok(program, `ANNOTATE_PROGRAMS should hold ${name}`);
      assert.equal(program.source, e2eSource(name), `${name} should carry the text of e2e/programs/${name}, as programs.ts seeds it`);
      assert.deepEqual(program.types, types, `${name} types should be ${show(types)} because ${why}; got ${show(program.types)}`);
    }
  });
});

describe('canBeList', () => {
  const can = (type, expected, why) => expectCall('canBeList', canBeList, [type], expected, why);
  it('true with a value and a next field', () => {
    can(ITEM, true, 'item has id and next');
    can(NODE, true, 'node has value and next');
    can(BST_NODE, true, 'two nexts are still a next');
    can({ name: 'struct one', values: ['struct one * next'], nexts: ['struct one * next'] }, true, 'the next pointer may also be the value');
  });
  it('false without a value or without a next field', () => {
    can(PAIR, false, 'pair has neither');
    can({ name: 'struct pair', values: ['int a', 'int b'], nexts: [] }, false, 'values but no self pointer');
    can({ name: 'struct odd', values: [], nexts: ['struct odd * next'] }, false, 'a next but no value');
  });
});

/** Each program's functions as [name, signature line, closing brace line], read off its source. */
const FUNCTIONS = {
  'annotate.c': [['add', 20, 27], ['main', 29, 52]],
  'delete.c': [['prepend', 8, 13], ['delete_first', 15, 19], ['reverse', 21, 30], ['main', 32, 41]],
  'linked_list.c': [['prepend', 8, 13], ['main', 15, 22]],
  'bst.c': [['insert', 9, 23], ['main', 25, 32]],
  'functions.c': [['square', 1, 4], ['main', 6, 10]],
};
const functionOf = (name, line) => FUNCTIONS[name].find(([, first, last]) => line >= first && line <= last)?.[0] ?? null;
/** `line N "text": expected X, got Y` for every line of `name` where `frameOf` disagrees with FUNCTIONS. */
const wrongLines = (name, frameOf) =>
  ANNOTATE_PROGRAMS[name].source.split('\n').flatMap((text, index) => {
    const line = index + 1;
    const got = frameOf(line);
    return got === functionOf(name, line) ? [] : [`line ${line} ${show(text)}: expected ${show(functionOf(name, line))}, got ${show(got)}`];
  });

describe('functionAtLine', () => {
  for (const name of Object.keys(FUNCTIONS)) {
    it(`${name}: the enclosing function on every line of a function, null on includes, structs and blanks`, () => {
      const wrong = wrongLines(name, (line) => functionAtLine(ANNOTATE_PROGRAMS[name].source, line));
      assert.deepEqual(wrong, [], `functionAtLine(${name} source, line) should follow ${show(FUNCTIONS[name])} ([function, signature line, closing brace line]) and be null elsewhere; wrong lines: ${wrong.join('; ')}`);
    });
  }
  it('null for lines outside the source', () => {
    for (const name of Object.keys(FUNCTIONS)) {
      const { source } = ANNOTATE_PROGRAMS[name];
      const count = source.split('\n').length;
      for (const line of [0, -1, count + 1, 1000]) {
        expectCall('functionAtLine', functionAtLine, [source, line], null, `${name} has ${count} lines split at newlines: line ${line} is in no function`);
      }
    }
  });
});

describe('frameAtLine', () => {
  const frame = (program, line, expected, why) => expectCall('frameAtLine', frameAtLine, [program, line], expected, why);
  it('the function the step is in, for the lines the debugger stops on', () => {
    frame('delete.c', 9, 'prepend', 'delete.c line 9 allocates the node in prepend');
    frame('delete.c', 16, 'delete_first', 'delete.c line 16 reads head->next in delete_first');
    frame('delete.c', 24, 'reverse', 'delete.c line 24 is in the loop of reverse');
    frame('delete.c', 34, 'main', 'delete.c line 34 calls prepend from main');
    frame('annotate.c', 21, 'add', 'annotate.c line 21 allocates the item in add');
    frame('annotate.c', 37, 'main', 'annotate.c SETTLED_LINE 37 is in main');
    frame('linked_list.c', 9, 'prepend', 'linked_list.c line 9 is in prepend');
    frame('bst.c', 11, 'insert', 'bst.c line 11 is in the if block of insert');
    frame('functions.c', 2, 'square', 'functions.c line 2 is in square');
  });
  for (const name of Object.keys(FUNCTIONS)) {
    it(`${name}: the same function as functionAtLine on every line`, () => {
      const wrong = wrongLines(name, (line) => frameAtLine(name, line));
      assert.deepEqual(wrong, [], `frameAtLine(${show(name)}, line) should follow ${show(FUNCTIONS[name])} and be null elsewhere; wrong lines: ${wrong.join('; ')}`);
    });
  }
  it('null with no program, no line, or a program the Configure spec does not open', () => {
    frame(null, 24, null, 'no session started: no program');
    frame('delete.c', null, null, 'no step shown: no line highlighted');
    frame('delete.c', 14, null, 'delete.c line 14 is the blank between prepend and delete_first');
    frame('missing.c', 9, null, 'no such program');
    for (const name of ['constructor', '__proto__', 'toString']) frame(name, 1, null, `${show(name)} is not a program, whatever Object.prototype holds`);
  });
});
