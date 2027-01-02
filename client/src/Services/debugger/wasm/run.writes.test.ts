import { describe, expect, it } from 'vitest';
import { DebugSection, readDebugSection } from './debugSection';
import { compileAndInstrument } from './instrumenter';
import { NULL_DEREFERENCE_MESSAGE, runWasi, TraceEvent } from './run';
import { CLANG_TIMEOUT } from './__tests__/recordingTestKit';

// structs.written(address, size), step 4d in docs/structs-compiler.md
// (section 12), as runWasi passes it on to onTrace: { type: 'written',
// address, size }. Needs the instrumenter built first: `pnpm run
// instrumenter` from the repo root.

type Written = { type: 'written'; address: number; size: number };
/** Until run.ts has it, TraceEvent doesn't list `written`. */
type Event = TraceEvent | Written;

type Block = { pointer: number; size: number };

type Trace = {
  source: string[];
  debug: DebugSection;
  events: Event[];
  end: { exitCode: number } | { error: string };
};

const unsigned = (value: number) => (value < 0 ? value + 2 ** 32 : value);
const hex = (value: number) => `0x${value.toString(16)}`;

/** Compiles, instruments and runs a program with `input` as stdin, keeping every trace event. */
const trace = async (source: string, input = ''): Promise<Trace> => {
  const compiled = await compileAndInstrument('main.c', source);
  if (!compiled.ok) throw new Error(compiled.errors);
  const debug = readDebugSection(await WebAssembly.compile(compiled.wasm));
  const events: Event[] = [];
  const end = await runWasi(compiled.wasm, {
    input: { text: input, eof: true },
    onOutput: () => {},
    onTrace: (event) => {
      events.push(event as Event);
    },
  }).then(
    ({ exitCode }) => ({ exitCode }),
    (error) => ({ error: error instanceof Error ? error.message : String(error) })
  );
  return { source: source.split('\n'), debug, events, end };
};

const describeLine = ({ source }: Trace, line: number | null) =>
  line === null ? 'before any line' : `line ${line} (${source[line - 1]?.trim()})`;

/** Each `written` event with the line of the statement running when it came, and its place in the trace. */
const writesWithLines = ({ debug, events }: Trace) => {
  let line: number | null = null;
  const writes: { address: number; size: number; line: number | null; at: number }[] = [];
  events.forEach((event, at) => {
    if (event.type === 'line') line = debug.statements[event.statement]?.line ?? null;
    else if (event.type === 'written')
      writes.push({ address: event.address, size: event.size, line, at });
  });
  return writes;
};

/** Every write, as "line 8 (...): 0x10a40 (4 bytes)", for messages. */
const describeWrites = (run: Trace) =>
  writesWithLines(run)
    .map(({ address, size, line }) => `${describeLine(run, line)}: ${hex(address)} (${size} bytes)`)
    .join('\n') || 'no writes at all';

/** The blocks malloc, calloc and realloc gave, in order, each with where in the trace it was reported. */
const allocations = ({ events }: Trace) => {
  const blocks = new Map<number, Block & { at: number }>();
  events.forEach((event, at) => {
    if (event.type !== 'allocated') return;
    const pointer = unsigned(event.pointer);
    blocks.set(pointer, { pointer, size: unsigned(event.size), at });
  });
  return [...blocks.values()];
};

/**
 * The writes that start inside the named blocks after each was allocated, in
 * order, as "line 8 (n->value = 0;): n+0 (4 bytes)".
 */
const writesInside = (run: Trace, blocks: Record<string, Block & { at: number }>) =>
  writesWithLines(run).flatMap(({ address, size, line, at }) => {
    const inside = Object.entries(blocks).find(
      ([, block]) =>
        at > block.at && address >= block.pointer && address < block.pointer + block.size
    );
    if (!inside) return [];
    const [name, block] = inside;
    return [`${describeLine(run, line)}: ${name}+${address - block.pointer} (${size} bytes)`];
  });

/** The offsets inside `block` that writes on `line` cover, after the block was allocated, sorted. */
const bytesWrittenOnLine = (run: Trace, block: Block & { at: number }, line: number) => {
  const covered = new Set<number>();
  writesWithLines(run)
    .filter((write) => write.line === line && write.at > block.at)
    .forEach(({ address, size }) => {
      for (let byte = address; byte < address + size; byte++) {
        if (byte >= block.pointer && byte < block.pointer + block.size)
          covered.add(byte - block.pointer);
      }
    });
  return [...covered].sort((a, b) => a - b);
};

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

/** The line of the source whose text ends with `// @marker`. */
const markerLine = (source: string, marker: string) => {
  const line = source.split('\n').findIndex((text) => text.trimEnd().endsWith(`// @${marker}`)) + 1;
  if (line === 0) throw new Error(`no line marked @${marker}`);
  return line;
};

/** A struct's field offsets, by name, from the debug section. */
const fieldOffsets = ({ debug }: Trace, structName: string) => {
  const struct = debug.types.find((type) => type.kind === 'struct' && type.name === structName);
  if (struct?.kind !== 'struct') throw new Error(`no ${structName} in the debug section`);
  return Object.fromEntries(struct.fields.map((field) => [field.name, field.offset]));
};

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

describe("runWasi reports the writes an instrumented program makes, the C library's too", () => {
  it(
    'reports each store with its address and size: 1, 2, 4 and 8 bytes',
    async () => {
      const source = `#include <stdlib.h>
struct mixed { char c; short s; int i; long long l; double d; };
int main(void) {
    struct mixed *m = malloc(sizeof *m);
    m->c = 'x';
    m->s = -2;
    m->i = 7;
    m->l = 1LL << 40;
    m->d = 2.5;
    return 0;
}`;
      const run = await trace(source);
      const [m] = allocations(run);
      const at = fieldOffsets(run, 'struct mixed');

      expect(
        run.end,
        'widths program (store a char, short, int, long long and double into a malloc’d struct mixed): how it ended'
      ).toEqual({ exitCode: 0 });
      expect(
        writesInside(run, { m }),
        `widths program: writes inside the malloc'd struct mixed after malloc returned (c at +${at.c}, s at +${at.s}, i at +${at.i}, l at +${at.l}, d at +${at.d}), each with its size. All writes:\n${describeWrites(run)}`
      ).toEqual([
        `line 5 (m->c = 'x';): m+${at.c} (1 bytes)`,
        `line 6 (m->s = -2;): m+${at.s} (2 bytes)`,
        `line 7 (m->i = 7;): m+${at.i} (4 bytes)`,
        `line 8 (m->l = 1LL << 40;): m+${at.l} (8 bytes)`,
        `line 9 (m->d = 2.5;): m+${at.d} (8 bytes)`,
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'reports a struct copy that clang makes with memory.copy, and a memset it makes with memory.fill, as one write of their length',
    async () => {
      // clang -O0 copies a struct of more than 64 bytes with memory.copy, and
      // compiles a memset of a known size to memory.fill.
      const source = `#include <stdlib.h>
#include <string.h>
struct big { int values[32]; };
int main(void) {
    struct big *p = malloc(sizeof *p);
    struct big *q = malloc(sizeof *q);
    memset(p, 0, sizeof *p);
    *q = *p;
    return q->values[31];
}`;
      const run = await trace(source);
      const [p, q] = allocations(run);

      expect(
        run.end,
        'big copy program (memset p, then struct big *q = *p, 128 bytes each): how it ended'
      ).toEqual({ exitCode: 0 });
      expect(
        writesInside(run, { p, q }),
        `big copy program: writes inside the two malloc'd 128-byte struct bigs after malloc returned. All writes:\n${describeWrites(run)}`
      ).toEqual([
        'line 7 (memset(p, 0, sizeof *p);): p+0 (128 bytes)',
        'line 8 (*q = *p;): q+0 (128 bytes)',
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'reports what the C library writes into the heap: strcpy, and scanf of a number',
    async () => {
      const source = `#include <stdio.h>
#include <stdlib.h>
#include <string.h>
struct named { char name[8]; int value; };
int main(void) {
    struct named *n = malloc(sizeof *n);
    strcpy(n->name, "abc"); // @strcpy
    scanf("%d", &n->value); // @scanf
    return n->value == 0 ? 0 : 1;
}`;
      const run = await trace(source, '0\n');
      const [n] = allocations(run);
      const at = fieldOffsets(run, 'struct named');

      expect(
        run.end,
        'library program (strcpy "abc" into n->name, then scanf "0" into n->value): how it ended'
      ).toEqual({ exitCode: 0 });
      expect(
        bytesWrittenOnLine(run, n, markerLine(source, 'strcpy')),
        `library program: bytes of the malloc'd struct named (name at +${at.name}, value at +${at.value}) written on the strcpy line: "abc" and its '\\0'. All writes:\n${describeWrites(run)}`
      ).toEqual(range(at.name, at.name + 4));
      expect(
        bytesWrittenOnLine(run, n, markerLine(source, 'scanf')),
        `library program: bytes of the struct named written on the scanf line, which reads 0 into value. All writes:\n${describeWrites(run)}`
      ).toEqual(range(at.value, at.value + 4));
    },
    CLANG_TIMEOUT
  );

  it(
    'reports what the host writes into the heap for fd_read (fread straight into a node) and random_get',
    async () => {
      // fread of 8 bytes has wasi-libc ask fd_read for 7 of them straight
      // into the node, so only the host knows they were written.
      const source = `#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
struct raw { char head[4]; char tail[4]; int after; };
int main(void) {
    struct raw *r = malloc(sizeof *r);
    struct raw *s = malloc(sizeof *s);
    size_t got = fread(r->head, 1, 8, stdin); // @fread
    int failed = getentropy(s->head, 8); // @random
    return got == 8 && failed == 0 ? 0 : 1;
}`;
      const run = await trace(source, 'abcdefgh\n');
      const [r, s] = allocations(run);

      expect(
        run.end,
        'host program (fread 8 bytes of "abcdefgh\\n" into r, getentropy 8 bytes into s): how it ended'
      ).toEqual({ exitCode: 0 });
      expect(
        bytesWrittenOnLine(run, r, markerLine(source, 'fread')),
        `host program: bytes of the malloc'd struct raw r written on the fread line: all 8 of head and tail, and not after. All writes:\n${describeWrites(run)}`
      ).toEqual(range(0, 8));
      expect(
        bytesWrittenOnLine(run, s, markerLine(source, 'random')),
        `host program: bytes of the malloc'd struct raw s written on the getentropy line (random_get): all 8 of head and tail. All writes:\n${describeWrites(run)}`
      ).toEqual(range(0, 8));
    },
    CLANG_TIMEOUT
  );

  it(
    'reports a calloc’s whole allocation as written, as the next event after it’s allocated',
    async () => {
      const source = `#include <stdlib.h>
struct node { int value; struct node *left; struct node *right; };
int main(void) {
    struct node *n = calloc(3, sizeof *n);
    return n->value;
}`;
      const run = await trace(source);
      const [n] = allocations(run);
      const next = run.events[n.at + 1];

      expect(run.end, 'calloc program (calloc(3, sizeof(struct node))): how it ended').toEqual({
        exitCode: 0,
      });
      expect(n.size, 'calloc program: size of the calloc’d block').toBe(36);
      expect(
        next,
        `calloc program: the event after calloc's allocated(${hex(n.pointer)}, 36). All writes:\n${describeWrites(run)}`
      ).toEqual({ type: 'written', address: n.pointer, size: 36 });
    },
    CLANG_TIMEOUT
  );

  it(
    'reports no write to locals and parameters, nor the fill of a frame',
    async () => {
      const source = `int add_one(int x) {
    int y = x + 1;
    x = 0;
    return y;
}
int main(void) {
    int a = 3;
    int b = add_one(a);
    return b == 4 ? 0 : 1;
}`;
      const run = await trace(source);
      const locals = {
        x: variableAt(run, 3, 'x'),
        y: variableAt(run, 3, 'y'),
        a: variableAt(run, 8, 'a'),
        b: variableAt(run, 9, 'b'),
      };
      const touching = writesWithLines(run).flatMap(({ address, size, line }) =>
        Object.entries(locals)
          .filter(
            ([, local]) => address < local.pointer + local.size && local.pointer < address + size
          )
          .map(
            ([name]) => `${describeLine(run, line)}: ${hex(address)} (${size} bytes) over ${name}`
          )
      );

      expect(
        run.end,
        'locals program (a = 3, b = add_one(a), which sets y and x): how it ended'
      ).toEqual({ exitCode: 0 });
      expect(
        touching,
        `locals program: writes over the stack slots of x (${hex(locals.x.pointer)}), y (${hex(locals.y.pointer)}), a (${hex(locals.a.pointer)}) and b (${hex(locals.b.pointer)}), which are below the stack pointer's first value and so never reported`
      ).toEqual([]);
    },
    CLANG_TIMEOUT
  );

  it(
    "reports a store to the program's globals, which sit above the stack, with its address and size",
    async () => {
      const source = `#include <stdio.h>
int counter;
int table[4];
int main(void) {
    printf("%u %u\\n", (unsigned)&counter, (unsigned)&table);
    counter = 7;
    table[2] = 30;
    return 0;
}`;
      let printed = '';
      const run = await trace(source);
      const compiled = await compileAndInstrument('main.c', source);
      if (!compiled.ok) throw new Error(compiled.errors);
      await runWasi(compiled.wasm, {
        onOutput: (text) => {
          printed += text;
        },
      });
      const [counter, table] = printed.trim().split(' ').map(Number);
      const globals = {
        counter: { pointer: counter, size: 4, at: -1 },
        table: { pointer: table, size: 16, at: -1 },
      };

      expect(
        run.end,
        'globals program (prints &counter and &table, then counter = 7 and table[2] = 30): how it ended'
      ).toEqual({ exitCode: 0 });
      expect(
        writesInside(run, globals).filter((write) => !write.startsWith('line 5 ')),
        `globals program: writes inside counter (printed at ${hex(counter)}) and table (printed at ${hex(table)}, table[2] at +8), after the printf on line 5. All writes:\n${describeWrites(run)}`
      ).toEqual([
        'line 6 (counter = 7;): counter+0 (4 bytes)',
        'line 7 (table[2] = 30;): table+8 (4 bytes)',
      ]);
    },
    CLANG_TIMEOUT
  );

  it(
    'reports no write through NULL, and stops there as before',
    async () => {
      const source = `#include <stdlib.h>
struct node { int value; struct node *left; struct node *right; };
int main(void) {
    struct node *n = malloc(sizeof *n);
    n->value = 1;
    n = NULL;
    n->value = 2;
    return 0;
}`;
      const run = await trace(source);
      const [n] = allocations(run);
      const belowNull = writesWithLines(run).filter(({ address }) => address < 1024);

      expect(
        run.end,
        'NULL program (n->value = 1, then n = NULL and n->value = 2): how runWasi settled'
      ).toEqual({ error: NULL_DEREFERENCE_MESSAGE });
      expect(
        belowNull.map(
          ({ address, size, line }) => `${describeLine(run, line)}: ${hex(address)} (${size} bytes)`
        ),
        'NULL program: writes reported below address 1024, where a NULL dereference lands'
      ).toEqual([]);
      expect(
        writesInside(run, { n }),
        `NULL program: writes inside the malloc'd node. All writes:\n${describeWrites(run)}`
      ).toEqual(['line 5 (n->value = 1;): n+0 (4 bytes)']);
    },
    CLANG_TIMEOUT
  );

  it(
    'reports an address in the upper half of memory as a positive number',
    async () => {
      // Too high to exist, so the write is reported and then crashes the program.
      const source = `int main(void) {
    *(volatile int *)0x80000010u = 1;
    return 0;
}`;
      const run = await trace(source);

      expect(
        run.end,
        'high address program (writes 0x80000010, past the end of memory): how it ended'
      ).toHaveProperty('error');
      expect(
        writesWithLines(run)
          .filter(({ line }) => line === 2)
          .map(
            ({ address, size, line }) =>
              `${describeLine(run, line)}: ${hex(address)} (${size} bytes)`
          ),
        `high address program: writes reported on line 2 before it crashed (the C library's writes to its own globals before main aren't compared). All writes:\n${describeWrites(run)}`
      ).toEqual(['line 2 (*(volatile int *)0x80000010u = 1;): 0x80000010 (4 bytes)']);
    },
    CLANG_TIMEOUT
  );
});
