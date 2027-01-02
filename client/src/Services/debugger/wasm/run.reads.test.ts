import { describe, expect, it } from 'vitest';
import { compileC } from './clang';
import { DebugSection, readDebugSection } from './debugSection';
import { compileAndInstrument } from './instrumenter';
import { NULL_DEREFERENCE_MESSAGE, runWasi, TraceEvent } from './run';
import { CLANG_TIMEOUT } from './__tests__/recordingTestKit';

// structs.read(address), step 1a in docs/structs-compiler.md. Needs the
// instrumenter built first: `pnpm run instrumenter` from the repo root.

type Block = { pointer: number; size: number };

type Trace = {
  source: string[];
  debug: DebugSection;
  events: TraceEvent[];
  output: string;
  end: { exitCode: number } | { error: string };
};

const unsigned = (value: number) => (value < 0 ? value + 2 ** 32 : value);

const hex = (value: number) => `0x${value.toString(16)}`;

/** Compiles, instruments and runs a program, keeping every trace event, even if it crashes. */
const trace = async (source: string): Promise<Trace> => {
  const compiled = await compileAndInstrument('main.c', source);
  if (!compiled.ok) throw new Error(compiled.errors);
  const debug = readDebugSection(await WebAssembly.compile(compiled.wasm));
  const events: TraceEvent[] = [];
  let output = '';
  const end = await runWasi(compiled.wasm, {
    onOutput: (text) => {
      output += text;
    },
    onTrace: (event) => {
      events.push(event);
    },
  }).then(
    ({ exitCode }) => ({ exitCode }),
    (error) => ({ error: error instanceof Error ? error.message : String(error) })
  );
  return { source: source.split('\n'), debug, events, output, end };
};

/** Compiles a program without the instrumenter and runs it. */
const runPlain = async (source: string) => {
  const compiled = await compileC('main.c', source);
  if (!compiled.ok) throw new Error(compiled.errors);
  let output = '';
  const { exitCode } = await runWasi(compiled.wasm, {
    onOutput: (text) => {
      output += text;
    },
  });
  return { exitCode, output };
};

/** "line 8 (int value = node->value;)", for messages. */
const describeLine = ({ source }: Trace, line: number | null) =>
  line === null ? 'before any line' : `line ${line} (${source[line - 1]?.trim()})`;

/** Each read with the line of the statement running when it came: the last `line` event before it. */
const readsWithLines = ({ debug, events }: Trace) => {
  let line: number | null = null;
  const reads: { address: number; line: number | null }[] = [];
  events.forEach((event) => {
    if (event.type === 'line') line = debug.statements[event.statement]?.line ?? null;
    else if (event.type === 'read') reads.push({ address: event.address, line });
  });
  return reads;
};

/**
 * The blocks malloc gave, in the order the program allocated them. One
 * malloc can be reported more than once, so each block is kept once.
 */
const allocations = ({ events }: Trace): Block[] => {
  const blocks = new Map<number, Block>();
  events.forEach((event) => {
    if (event.type !== 'allocated') return;
    const pointer = unsigned(event.pointer);
    if (!blocks.has(pointer)) blocks.set(pointer, { pointer, size: unsigned(event.size) });
  });
  return [...blocks.values()];
};

/**
 * The reads that land inside the named blocks, in the order they came, as
 * "line 8 (int value = node->value;): node+4".
 */
const readsInside = (run: Trace, blocks: Record<string, Block>) =>
  readsWithLines(run).flatMap(({ address, line }) => {
    const inside = Object.entries(blocks).find(
      ([, block]) => address >= block.pointer && address < block.pointer + block.size
    );
    if (!inside) return [];
    const [name, block] = inside;
    return [`${describeLine(run, line)}: ${name}+${address - block.pointer}`];
  });

/** Every read, as "line 8 (...): 0x10a40", for messages. */
const describeReads = (run: Trace) =>
  readsWithLines(run)
    .map(({ address, line }) => `${describeLine(run, line)}: ${hex(address)}`)
    .join('\n') || 'no reads at all';

/** Where a variable is, from the frame base of the first statement on `line` and its offset there. */
const variableAt = (run: Trace, line: number, name: string): Block => {
  const event = run.events.find(
    (e) => e.type === 'line' && run.debug.statements[e.statement]?.line === line
  );
  if (event?.type !== 'line') throw new Error(`no statement ran on ${describeLine(run, line)}`);
  const variable = run.debug.statements[event.statement].variables.find((v) => v.name === name);
  if (!variable || !('offset' in variable)) {
    throw new Error(`no frame variable ${name} in scope on ${describeLine(run, line)}`);
  }
  const type = run.debug.types[variable.type];
  if (type.kind === 'variable-length array') {
    throw new Error(`${name} on ${describeLine(run, line)} is a variable-length array`);
  }
  return {
    pointer: unsigned(event.frameBase + variable.offset),
    size: type.size,
  };
};

/** A struct's field offsets, by name, from the debug section. */
const fieldOffsets = ({ debug }: Trace, structName: string) => {
  const struct = debug.types.find((type) => type.kind === 'struct' && type.name === structName);
  if (struct?.kind !== 'struct') throw new Error(`no ${structName} in the debug section`);
  return Object.fromEntries(struct.fields.map((field) => [field.name, field.offset]));
};

const NODE = 'struct node { int value; struct node *left; struct node *right; };';

describe('runWasi reports the reads an instrumented program makes', () => {
  it(
    "reports a field's address, not the node's, on the statement that reads it",
    async () => {
      const source = `#include <stdlib.h>
${NODE}
int main(void) {
    struct node *node = calloc(1, sizeof *node);
    int value = node->value;
    struct node *left = node->left;
    struct node *right = node->right;
    return value + (left == right) == 1 ? 0 : 1;
}`;
      const run = await trace(source);
      const [node] = allocations(run);
      const fields = fieldOffsets(run, 'struct node');

      expect(
        run.end,
        'node fields program (calloc a struct node, then read value, left, right): how it ended'
      ).toEqual({ exitCode: 0 });
      expect(
        readsInside(run, { node }),
        `node fields program: reads inside the calloc'd struct node (value at +${fields.value}, left at +${fields.left}, right at +${fields.right}), by statement. All reads:\n${describeReads(run)}`
      ).toEqual([
        `line 5 (int value = node->value;): node+${fields.value}`,
        `line 6 (struct node *left = node->left;): node+${fields.left}`,
        `line 7 (struct node *right = node->right;): node+${fields.right}`,
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'reports no read inside a node on a line that only writes to it',
    async () => {
      const source = `#include <stdlib.h>
${NODE}
int main(void) {
    struct node *node = malloc(sizeof *node);
    node->value = 5;
    node->left = NULL;
    int value = node->value;
    return value == 5 ? 0 : 1;
}`;
      const run = await trace(source);
      const [node] = allocations(run);

      expect(
        run.end,
        'node writes program (node->value = 5; node->left = NULL; then read node->value): how it ended'
      ).toEqual({ exitCode: 0 });
      expect(
        readsInside(run, { node }),
        `node writes program: reads inside the malloc'd struct node. Lines 5 and 6 only store, so the one read is line 7's. All reads:\n${describeReads(run)}`
      ).toEqual(['line 7 (int value = node->value;): node+0']);
    },
    CLANG_TIMEOUT
  );

  const walk = `#include <stdio.h>
#include <stdlib.h>
${NODE}
struct node *make(int value, struct node *left) {
    struct node *node = malloc(sizeof *node);
    node->value = value;
    node->left = left;
    node->right = NULL;
    return node;
}
int main(void) {
    struct node *head = make(1, make(2, make(3, NULL)));
    int total = 0;
    struct node *n = head;
    while (n != NULL) {
        total += n->value;
        n = n->left;
    }
    printf("total %d\\n", total);
    return total;
}`;

  it(
    'reports reads in the order the program makes them, walking along nodes',
    async () => {
      const run = await trace(walk);
      // make(3, NULL) runs first, so the nodes are allocated 3, 2, 1.
      const [node3, node2, node1] = allocations(run);

      expect(
        readsInside(run, { node1, node2, node3 }),
        `walk program (head = 1 -> 2 -> 3 along left, then total += n->value; n = n->left;): reads inside the nodes, in order. All reads:\n${describeReads(run)}`
      ).toEqual([
        'line 16 (total += n->value;): node1+0',
        'line 17 (n = n->left;): node1+4',
        'line 16 (total += n->value;): node2+0',
        'line 17 (n = n->left;): node2+4',
        'line 16 (total += n->value;): node3+0',
        'line 17 (n = n->left;): node3+4',
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    "leaves the program's output and exit code as they are without the instrumenter",
    async () => {
      const run = await trace(walk);
      const plain = await runPlain(walk);

      expect(
        readsWithLines(run).length,
        'walk program, instrumented: number of reads reported'
      ).toBeGreaterThan(0);
      expect(
        { end: run.end, output: run.output },
        'walk program (prints "total 6" and returns 6): how it ended and its output instrumented, which should be what it gives compiled without the instrumenter'
      ).toEqual({ end: { exitCode: plain.exitCode }, output: plain.output });
      expect(plain, 'walk program compiled without the instrumenter: exit code and output').toEqual(
        { exitCode: 6, output: 'total 6\n' }
      );
    },
    CLANG_TIMEOUT
  );

  it(
    "reports a global's real address, including an element of a global array",
    async () => {
      const source = `#include <stdio.h>
int counter = 7;
int table[4] = {10, 20, 30, 40};
int main(void) {
    printf("%u %u\\n", (unsigned)&counter, (unsigned)&table);
    int a = counter;
    int b = table[2];
    return a + b == 37 ? 0 : 1;
}`;
      const run = await trace(source);
      const [counter, table] = run.output.trim().split(' ').map(Number);

      expect(
        run.end,
        'globals program (prints &counter and &table, then reads counter and table[2]): how it ended'
      ).toEqual({ exitCode: 0 });
      expect(
        readsInside(run, {
          counter: { pointer: counter, size: 4 },
          table: { pointer: table, size: 16 },
        }),
        `globals program: reads of counter (printed at ${hex(counter)}) and table (printed at ${hex(table)}, table[2] at +8). All reads:\n${describeReads(run)}`
      ).toEqual(['line 6 (int a = counter;): counter+0', 'line 7 (int b = table[2];): table+8']);
    },
    CLANG_TIMEOUT
  );

  it(
    'reports reads of locals and parameters, at their place in the stack frame',
    async () => {
      const source = `int add_one(int x) {
    return x + 1;
}
int main(void) {
    int a = 3;
    int b = add_one(a);
    return b == 4 ? 0 : 1;
}`;
      const run = await trace(source);
      const x = variableAt(run, 2, 'x');
      const a = variableAt(run, 6, 'a');
      const b = variableAt(run, 7, 'b');

      expect(run.end, 'locals program (add_one(a) with a = 3): how it ended').toEqual({
        exitCode: 0,
      });
      expect(
        readsInside(run, { x, a, b }),
        `locals program: reads of parameter x (add_one's frame base + its offset: ${hex(x.pointer)}), and locals a (${hex(a.pointer)}) and b (${hex(b.pointer)}) in main's frame. All reads:\n${describeReads(run)}`
      ).toEqual([
        'line 6 (int b = add_one(a);): a+0',
        'line 2 (return x + 1;): x+0',
        'line 7 (return b == 4 ? 0 : 1;): b+0',
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'reports the source of a struct copy that clang makes with memory.copy',
    async () => {
      // clang -O0 copies a struct of more than 64 bytes with memory.copy, and a
      // smaller one with a load per 8 bytes.
      const source = `#include <stdlib.h>
struct big { int values[32]; };
int main(void) {
    struct big *p = malloc(sizeof *p);
    for (int i = 0; i < 32; i++) p->values[i] = i;
    struct big copy = *p;
    return copy.values[31] == 31 ? 0 : 1;
}`;
      const run = await trace(source);
      const [big] = allocations(run);

      expect(
        run.end,
        "struct copy program (fill a malloc'd 128-byte struct big, then struct big copy = *p): how it ended"
      ).toEqual({ exitCode: 0 });
      expect(
        readsInside(run, { p: big }),
        `struct copy program: reads inside the malloc'd struct big. Line 5 only stores; line 6 copies it from p+0. All reads:\n${describeReads(run)}`
      ).toEqual(['line 6 (struct big copy = *p;): p+0']);
    },
    CLANG_TIMEOUT
  );

  it(
    "doesn't report the C library's reads",
    async () => {
      const source = `#include <stdlib.h>
#include <string.h>
int main(void) {
    char *buffer = malloc(16);
    buffer[0] = 'a'; buffer[1] = 'b'; buffer[2] = 'c'; buffer[3] = 0;
    size_t length = strlen(buffer);
    int different = memcmp(buffer, "abc", 4);
    char last = buffer[2];
    return length == 3 && different == 0 && last == 'c' ? 0 : 1;
}`;
      const run = await trace(source);
      const [buffer] = allocations(run);

      expect(
        run.end,
        'C library program (strlen and memcmp over a malloc\'d "abc", then read buffer[2]): how it ended'
      ).toEqual({ exitCode: 0 });
      expect(
        readsInside(run, { buffer }),
        `C library program: reads inside the malloc'd buffer. strlen (line 6) and memcmp (line 7) read it inside the C library, which isn't reported; line 8 reads buffer[2] itself. All reads:\n${describeReads(run)}`
      ).toEqual(['line 8 (char last = buffer[2];): buffer+2']);
    },
    CLANG_TIMEOUT
  );

  it(
    'stops at a NULL dereference as before, reporting no read below 1024',
    async () => {
      const source = `#include <stdlib.h>
${NODE}
int main(void) {
    struct node *node = calloc(1, sizeof *node);
    int value = node->value;
    node = NULL;
    return node->left == NULL ? value : 1;
}`;
      const run = await trace(source);
      const [node] = allocations(run);
      const belowNull = readsWithLines(run).filter(({ address }) => address < 1024);

      expect(
        run.end,
        'NULL program (read node->value, then node = NULL and read node->left): how runWasi settled'
      ).toEqual({ error: NULL_DEREFERENCE_MESSAGE });
      expect(
        belowNull.map(({ address, line }) => `${describeLine(run, line)}: ${hex(address)}`),
        'NULL program: reads reported below address 1024, where a NULL dereference lands'
      ).toEqual([]);
      expect(
        readsInside(run, { node }),
        `NULL program: reads inside the calloc'd node before it's set to NULL. All reads:\n${describeReads(run)}`
      ).toEqual(['line 5 (int value = node->value;): node+0']);
    },
    CLANG_TIMEOUT
  );

  it(
    'reports reads of a char, short, long long and double at their start, and they still read right',
    async () => {
      const source = `#include <stdio.h>
#include <stdlib.h>
struct mixed { char c; short s; long long l; double d; };
int main(void) {
    struct mixed *m = malloc(sizeof *m);
    m->c = 'x'; m->s = -2; m->l = 1LL << 40; m->d = 2.5;
    char c = m->c;
    short s = m->s;
    long long l = m->l;
    double d = m->d;
    printf("%c %d %lld %.1f\\n", c, s, l, d);
    return 0;
}`;
      const run = await trace(source);
      const [m] = allocations(run);
      const fields = fieldOffsets(run, 'struct mixed');

      expect(
        { end: run.end, output: run.output },
        "widths program (store then read back a char, short, long long and double in a malloc'd struct): how it ended and what it printed"
      ).toEqual({ end: { exitCode: 0 }, output: 'x -2 1099511627776 2.5\n' });
      expect(
        readsInside(run, { m }),
        `widths program: reads inside the malloc'd struct mixed (c at +${fields.c}, s at +${fields.s}, l at +${fields.l}, d at +${fields.d}). All reads:\n${describeReads(run)}`
      ).toEqual([
        `line 7 (char c = m->c;): m+${fields.c}`,
        `line 8 (short s = m->s;): m+${fields.s}`,
        `line 9 (long long l = m->l;): m+${fields.l}`,
        `line 10 (double d = m->d;): m+${fields.d}`,
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'reports an address in the upper half of memory as a positive number',
    async () => {
      // Too high to exist, so the read is reported and then crashes the program.
      const source = `int main(void) {
    return *(volatile int *)0x80000010u;
}`;
      const run = await trace(source);

      expect(
        run.end,
        'high address program (reads 0x80000010, past the end of memory): how it ended'
      ).toHaveProperty('error');
      expect(
        readsWithLines(run).map(
          ({ address, line }) => `${describeLine(run, line)}: ${hex(address)}`
        ),
        'high address program: reads reported before it crashed'
      ).toEqual(['line 2 (return *(volatile int *)0x80000010u;): 0x80000010']);
    },
    CLANG_TIMEOUT
  );
});
