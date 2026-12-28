import { beforeAll, describe, expect, it } from 'vitest';
import { applyAll, compile, tableProgram } from './__tests__/stateArrayTestKit';
import { CLANG_TIMEOUT } from './__tests__/recordingTestKit';
import { openSession } from './session';

// What openSession refuses as a `state` of `//@structs array(...)`, and that a recording's size limit counts the
// states it keeps (step 10a, section 27 of docs/structs-compiler.md).

const programWith = (fields: string, declares = '') => `#include <stdlib.h>
${declares}
struct table { ${fields} };
//@structs array(struct table, data: keys, size: size, state: flags)
//@structs start(make_table)
struct table *make_table(void) {
    struct table *t = calloc(1, sizeof(struct table));
    return t;
}
`;

describe('openSession with a state it can’t use', () => {
  it.each([
    { what: 'an int, not a pointer', field: 'int flags;' },
    { what: 'an enum, not a pointer', field: 'enum state flags;' },
    { what: 'an array in the struct, not a pointer', field: 'int flags[4];' },
    { what: 'a pointer to double', field: 'double *flags;' },
    { what: 'a pointer to a struct', field: 'struct pair *flags;' },
    { what: 'a pointer to a pointer', field: 'int **flags;' },
    { what: 'a pointer to void', field: 'void *flags;' },
    { what: 'a pointer to a typedef of float', field: 'Weight *flags;' },
    { what: 'a pointer to a 16-byte integer', field: '__int128 *flags;' },
  ])(
    'throws when it is $what',
    async ({ what, field }) => {
      const wasm = await compile(
        'bad_state.c',
        programWith(
          `int *keys; int size; ${field}`,
          'enum state { OFF, ON }; struct pair { int a; int b; }; typedef float Weight;'
        )
      );
      expect(
        () => openSession(wasm),
        `struct table { int *keys; int size; ${field} } with state: flags, which is ${what}: openSession's error names the field`
      ).toThrow(/struct table\.flags.*integer/);
    },
    CLANG_TIMEOUT
  );

  it(
    'still checks data and size when the state is fine',
    async () => {
      const errorOf = async (fields: string) => {
        const wasm = await compile('bad_data.c', programWith(fields));
        try {
          openSession(wasm);
          return 'opened';
        } catch (error) {
          return String(error);
        }
      };
      const errors = await Promise.all(
        [
          'double *keys; int size; int *flags;',
          '__int128 *keys; int size; int *flags;',
          'int *keys; double size; int *flags;',
          'int *keys; __int128 size; int *flags;',
        ].map(errorOf)
      );
      expect(
        errors,
        'with an int * state: keys as double *, then __int128 *, then size as double, then __int128'
      ).toEqual([
        expect.stringContaining('struct table.keys'),
        expect.stringContaining('struct table.keys'),
        expect.stringContaining('struct table.size'),
        expect.stringContaining('struct table.size'),
      ]);
    },
    CLANG_TIMEOUT
  );
});

describe('the recording’s size limit', () => {
  const SIZE = 40;
  const TIMES = 30;
  let programs: { stated: Uint8Array<ArrayBuffer>; bare: Uint8Array<ArrayBuffer> };

  beforeAll(async () => {
    const [stated, bare] = await Promise.all([
      compile('stated.c', tableProgram({ element: 'int' })),
      compile('bare.c', tableProgram({ element: 'int', annotated: false })),
    ]);
    programs = { stated, bare };
  }, 2 * CLANG_TIMEOUT);

  const endWith = (program: 'stated' | 'bare', by: number, sizeLimit: number) => {
    const session = openSession(programs[program], { sizeLimit });
    applyAll(session, [['allocate', SIZE]]);
    return session.call('toggle', TIMES, by).end;
  };

  /** The smallest limit with which toggle(30, by) on 40 buckets still returns. */
  const sizeOf = (program: 'stated' | 'bare', by: number) => {
    const search = (tooSmall: number, enough: number): number => {
      if (enough - tooSmall === 1) return enough;
      const middle = Math.floor((tooSmall + enough) / 2);
      return 'returned' in endWith(program, by, middle)
        ? search(tooSmall, middle)
        : search(middle, enough);
    };
    return search(0, 1_000_000);
  };

  it('counts the states of each step that changed them', () => {
    const limit = sizeOf('bare', 1);
    expect(
      { bare: endWith('bare', 1, limit), stated: endWith('stated', 1, limit) },
      `toggle(${TIMES}, 1) on ${SIZE} buckets with a size limit of ${limit}, just enough without a state: how it ends without one and with one`
    ).toEqual({ bare: { returned: true }, stated: { sizeLimit: limit } });
    const added = sizeOf('stated', 1) - limit;
    // 31 different arrays of 40 one-digit flags, which are at least 40 digits and at most 81 characters of JSON.
    expect(
      added,
      `toggle(${TIMES}, 1), which changes a flag ${TIMES} times: how much the states add to its size`
    ).toBeGreaterThanOrEqual((TIMES + 1) * SIZE);
    expect(added, `the same, each array counted once`).toBeLessThanOrEqual(
      (TIMES + 1) * (2 * SIZE + 1)
    );
  });

  it('counts states that stay the same once', () => {
    const added = sizeOf('stated', 0) - sizeOf('bare', 0);
    expect(
      added,
      `toggle(${TIMES}, 0), which changes no flag: how much the states add to its size, one array of ${SIZE} flags`
    ).toBeLessThanOrEqual(2 * SIZE + 1);
    expect(added, `toggle(${TIMES}, 0): the states still count`).toBeGreaterThanOrEqual(SIZE);
  });
});
