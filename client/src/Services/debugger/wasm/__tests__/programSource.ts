import type {
  Expression,
  NumberType,
  Operator,
  ProgramFunction,
  RandomProgram,
  Statement,
} from './randomPrograms';

// Writes the programs of randomPrograms.ts as C. They always compile, and end: loops share `fuel`,
// and only `climb` calls itself. They set every local before it's read, and never go through NULL,
// as those are the two things the instrumenter means to change.

const PRELUDE = `#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
struct inner { short s; float f; };
struct pair { signed char c; double d; long long l; struct inner in; int a[3]; struct pair *next; };
int fuel = 40;
int counter = 3;
double ratio = 0.5;
long long table[4] = {1, -2, 3000000000LL, 4};
struct pair *list = NULL;
struct pair make_pair(double x) {
  struct pair made = {.c = 1, .d = x, .l = 5, .in = {2, 0.25f}, .a = {1, 2, 3}, .next = NULL};
  return made;
}
long long whole(double x) { return x; }
long long total = 0;
void note(double x) {
  long long part;
  memcpy(&part, &x, sizeof part);
  total = total * 31 + (x != x ? 7 : part);
}
double shown(double x) { return x != x ? 0 : x; }
long long climb(int n, long long x) {
  if (n <= 0) return x;
  return climb(n - 1, x * 3 + n) - n;
}
double sum(int count, ...) {
  va_list values;
  double added = 0;
  va_start(values, count);
  for (int i = 0; i < count; i++) added += va_arg(values, double);
  va_end(values);
  return added;
}
void push(double x) {
  struct pair *node = malloc(sizeof *node);
  *node = make_pair(x);
  node->next = list;
  list = node;
}
double pop(void) {
  if (list == NULL) return -1;
  struct pair *first = list;
  double x = first->d;
  list = first->next;
  free(first);
  return x;
}
`;

/** A piece of C with a number's value, and whether it's a float or double. */
type Value = { c: string; decimal: boolean };

/** What a piece of C can use where it is. */
type Scope = {
  /** Numbers it can read and change. */
  numbers: Value[];
  arrays: { name: string; size: number }[];
  structs: string[];
  callable: { name: string; signature: ProgramFunction }[];
  inLoop: boolean;
  leave: { returning: (value: Value) => string; label: string };
};

const isDecimal = (type: NumberType) => type === 'float' || type === 'double';

const numberCalled = (c: string, type: NumberType): Value => ({ c, decimal: isDecimal(type) });

/**
 * Converts a value to `type`. A decimal becomes a whole number in a call, as clang leaves a constant
 * that doesn't fit, such as (signed char)(double)128, uninitialised.
 */
const as = (type: NumberType, { c, decimal }: Value) =>
  decimal && !isDecimal(type) ? `(${type})whole(${c})` : `(${type})(${c})`;

const pick = <T>(from: T[], which: number): T => from[which % from.length];

const withStruct = (scope: Scope, struct: string): Scope => ({
  ...scope,
  numbers: [
    ...['c', 'l', 'in.s', 'a[2]'].map((field) => ({ c: `(${struct}).${field}`, decimal: false })),
    ...['d', 'in.f'].map((field) => ({ c: `(${struct}).${field}`, decimal: true })),
    ...scope.numbers,
  ],
  arrays: [{ name: `(${struct}).a`, size: 3 }, ...scope.arrays],
  structs: [struct, ...scope.structs],
});

const callOf = (scope: Scope, which: number, byPointer: boolean, given: Value[]): Value => {
  const argument = (index: number) => pick(given, index);
  const helpers: Value[] = [
    { c: `climb(${as('int', argument(0))} & 7, ${as('long long', argument(1))})`, decimal: false },
    {
      c: `sum(${given.length}, ${given.map((value) => as('double', value)).join(', ')})`,
      decimal: true,
    },
    { c: 'pop()', decimal: true },
  ];
  const index = which % (scope.callable.length * 3 + helpers.length);
  if (index >= scope.callable.length * 3) return helpers[index - scope.callable.length * 3];
  const { name, signature } = pick(scope.callable, index);
  const values = signature.parameters.map((type, i) =>
    type === 'struct' ? `make_pair(${argument(i).c})` : as(type, argument(i))
  );
  const call = `${name}${byPointer ? '_pointer' : ''}(${values.join(', ')})`;
  if (signature.returns === 'struct') return { c: `${call}.d`, decimal: true };
  if (signature.returns === 'void') return { c: `(${call}, 0)`, decimal: false };
  return numberCalled(call, signature.returns);
};

const writeBinary = (operator: Operator, left: Value, right: Value): Value => {
  const [leftInt, rightInt] = [as('int', left), as('int', right)];
  switch (operator) {
    case '+':
    case '-':
    case '*':
      return { c: `(${left.c} ${operator} ${right.c})`, decimal: left.decimal || right.decimal };
    case ',':
      return { c: `(${left.c}, ${right.c})`, decimal: right.decimal };
    case '/':
    case '%':
      return { c: `(${leftInt} ${operator} ((${rightInt} & 63) + 1))`, decimal: false };
    case '&':
    case '^':
    case '<<':
    case '>>':
      return { c: `(${leftInt} ${operator} (${rightInt} & 31))`, decimal: false };
    case '<':
    case '==':
    case '&&':
    case '||':
      return { c: `(${left.c} ${operator} ${right.c})`, decimal: false };
    default:
      return operator satisfies never;
  }
};

const write = (value: Expression, scope: Scope): Value => {
  const inner = (part: Expression) => write(part, scope);
  switch (value.is) {
    case 'number':
      return { c: value.value < 0 ? `(${value.value})` : `${value.value}`, decimal: false };
    case 'variable':
      return pick(scope.numbers, value.which);
    case 'element': {
      const { name, size } = pick(scope.arrays, value.which);
      return { c: `${name}[${as('unsigned', inner(value.index))} % ${size}]`, decimal: false };
    }
    case 'binary':
      return writeBinary(value.operator, inner(value.left), inner(value.right));
    case 'choice': {
      const [yes, no] = [inner(value.yes), inner(value.no)];
      return {
        c: `(${inner(value.test).c} ? ${yes.c} : ${no.c})`,
        decimal: yes.decimal || no.decimal,
      };
    }
    case 'cast':
      return numberCalled(as(value.to, inner(value.of)), value.to);
    case 'assignment': {
      const { c, decimal } = pick(scope.numbers, value.which);
      const given = inner(value.value);
      const fitting = decimal ? given.c : as('long long', given);
      return { c: `(${c} ${value.operator} ${fitting})`, decimal };
    }
    case 'increment': {
      const { c, decimal } = pick(scope.numbers, value.which);
      return { c: `(${c}++)`, decimal };
    }
    case 'call':
      return callOf(scope, value.which, value.byPointer, value.given.map(inner));
    default:
      return value satisfies never;
  }
};

const PRINTS = {
  integer: (value: Value) => `printf("%lld\\n", ${as('long long', value)});`,
  decimal: (value: Value) => `printf("%.9g ", shown(${value.c}));`,
  characters: (value: Value) => `putchar('a' + (${as('int', value)} & 15)); puts("");`,
  error: (value: Value) => `fprintf(stderr, "error %d\\n", ${as('int', value)});`,
};

const writeLeave = (
  { test, by, value }: Extract<Statement, { does: 'leave if' }>,
  scope: Scope
) => {
  const given = write(value, scope);
  const returns = scope.leave.returning(given);
  const how = {
    return: returns,
    break: scope.inLoop ? 'break;' : returns,
    continue: scope.inLoop ? 'continue;' : returns,
    goto: `goto ${scope.leave.label};`,
    exit: `exit(${as('int', given)} & 127);`,
    'dividing by zero': `note(${as('int', given)} / (counter - counter));`,
    aborting: 'abort();',
  }[by];
  return `if (${write(test, scope).c}) ${how}`;
};

const createWriter = () => {
  let names = 0;
  const nextName = (prefix: string) => {
    names += 1;
    return `${prefix}${names}`;
  };

  const writer = {
    array({ on, size, value }: Extract<Statement, { does: 'declare array' }>, scope: Scope) {
      const name = nextName('array');
      const count = nextName('count');
      const type = on === 'heap' ? 'int' : 'long long';
      const declared = {
        stack: [`long long ${name}[${size}];`],
        'variable-length': [`int ${count} = ${size};`, `long long ${name}[${count}];`],
        // The block after it makes realloc move it, so what it held has to be copied.
        heap: [
          `int *${name} = calloc(2, sizeof(int));`,
          `${name}[1] = 5;`,
          `void *after_${name} = malloc(8);`,
          `${name} = realloc(${name}, ${size + 30} * sizeof(int));`,
          `free(after_${name});`,
          `note(${name}[0] + ${name}[1]);`,
        ],
      }[on];
      const lines = [
        ...declared,
        `for (int i = 0; i < ${size}; i++) ${name}[i] = ${as(type, write(value, scope))} + i;`,
      ];
      return { lines, scope: { ...scope, arrays: [{ name, size }, ...scope.arrays] }, name };
    },

    loop({ how, times, body }: Extract<Statement, { does: 'loop' }>, scope: Scope): string[] {
      const i = nextName('i');
      const inside = writer.block(body, {
        ...scope,
        inLoop: true,
        numbers: [numberCalled(i, 'int'), ...scope.numbers],
      });
      const goesOn = `${i} < ${times} && fuel-- > 0`;
      switch (how) {
        case 'for':
          return [`for (int ${i} = 0; ${goesOn}; ${i}++) {`, ...inside, '}'];
        case 'while':
          return [`int ${i} = 0;`, `while (${goesOn}) {`, `${i}++;`, ...inside, '}'];
        case 'do':
          return [`int ${i} = 0;`, 'do {', `${i}++;`, ...inside, `} while (${goesOn});`];
        default:
          return how satisfies never;
      }
    },

    /** Writes a statement, and what the ones after it can use. `ends` goes at the end of its block. */
    statement(
      statement: Statement,
      scope: Scope
    ): { lines: string[]; scope: Scope; ends?: string } {
      const same = (...lines: string[]) => ({ lines, scope });
      switch (statement.does) {
        case 'evaluate':
          return same(`note(${write(statement.value, scope).c});`);
        case 'print':
          return same(PRINTS[statement.as](write(statement.value, scope)));
        case 'declare': {
          const name = nextName('n');
          return {
            lines: [
              `${statement.type} ${name} = ${as(statement.type, write(statement.value, scope))};`,
            ],
            scope: { ...scope, numbers: [numberCalled(name, statement.type), ...scope.numbers] },
          };
        }
        case 'declare array': {
          const { name, ...written } = writer.array(statement, scope);
          return statement.on === 'heap' ? { ...written, ends: `free(${name});` } : written;
        }
        case 'declare struct': {
          const name = nextName('pair');
          const made = `make_pair(${write(statement.value, scope).c})`;
          if (statement.on === 'stack')
            return { lines: [`struct pair ${name} = ${made};`], scope: withStruct(scope, name) };
          return {
            lines: [`struct pair *${name} = malloc(sizeof(struct pair));`, `*${name} = ${made};`],
            scope: withStruct(scope, `*${name}`),
            ends: `free(${name});`,
          };
        }
        case 'copy struct': {
          if (scope.structs.length === 0) return same(';');
          const [to, from] = [
            pick(scope.structs, statement.to),
            pick(scope.structs, statement.from),
          ];
          const size = 'sizeof(struct pair)';
          const copies = {
            '=': `${to} = ${from};`,
            memcpy: `memmove(&${to}, &${from}, ${size});`,
            memset: `memset(&${to}, 1, ${size});`,
          };
          return same(copies[statement.how]);
        }
        case 'change list':
          return same(
            statement.how === 'pop' ? 'pop();' : `push(${write(statement.value, scope).c});`
          );
        case 'read': {
          const name = nextName('typed');
          const read = {
            number: `scanf("%d", &${name});`,
            character: `${name} = getchar();`,
          }[statement.what];
          return {
            lines: [`int ${name} = 0;`, read],
            scope: { ...scope, numbers: [numberCalled(name, 'int'), ...scope.numbers] },
          };
        }
        case 'if':
          return same(
            `if (${write(statement.test, scope).c}) {`,
            ...writer.block(statement.yes, scope),
            '} else {',
            ...writer.block(statement.no, scope),
            '}'
          );
        case 'loop':
          return same('{', ...writer.loop(statement, scope), '}');
        case 'switch':
          return same(
            `switch (${as('unsigned', write(statement.on, scope))} % ${statement.cases.length + 1}) {`,
            ...statement.cases.flatMap(({ body, fallsThrough }, i) => [
              `case ${i}: {`,
              ...writer.block(body, scope),
              fallsThrough ? '}' : '} break;',
            ]),
            'default: counter++;',
            '}'
          );
        case 'leave if':
          return same(writeLeave(statement, scope));
        default:
          return statement satisfies never;
      }
    },

    block(statements: Statement[], outer: Scope): string[] {
      let scope = outer;
      const ends: string[] = [];
      const lines = statements.flatMap((statement) => {
        const written = writer.statement(statement, scope);
        scope = written.scope;
        if (written.ends) ends.unshift(written.ends);
        return written.lines;
      });
      return [...lines, ...ends].map((line) => `  ${line}`);
    },
  };
  return writer;
};

const GLOBALS: Pick<Scope, 'numbers' | 'arrays' | 'structs'> = {
  numbers: [
    numberCalled('counter', 'int'),
    numberCalled('ratio', 'double'),
    numberCalled('table[1]', 'long long'),
  ],
  arrays: [{ name: 'table', size: 4 }],
  structs: [],
};

const cType = (type: NumberType | 'struct' | 'void') => (type === 'struct' ? 'struct pair' : type);

const returning = (type: ProgramFunction['returns']) => (value: Value) => {
  if (type === 'void') return `{ note(${value.c}); return; }`;
  return type === 'struct' ? `return make_pair(${value.c});` : `return ${as(type, value)};`;
};

const writeFunction = (
  signature: ProgramFunction,
  index: number,
  callable: Scope['callable']
): string => {
  const name = `f${index}`;
  const parameters = signature.parameters.map((type, i) => ({ type, name: `p${i}` }));
  const leave = { returning: returning(signature.returns), label: 'out' };
  const scope = parameters.reduce<Scope>(
    (known, { type, name: parameter }) =>
      type === 'struct'
        ? withStruct(known, parameter)
        : { ...known, numbers: [numberCalled(parameter, type), ...known.numbers] },
    { ...GLOBALS, callable, inLoop: false, leave }
  );
  const types = parameters.map(({ type }) => cType(type)).join(', ') || 'void';
  const declared =
    parameters.map(({ type, name: parameter }) => `${cType(type)} ${parameter}`).join(', ') ||
    'void';
  const body = [
    '{',
    ...createWriter().block(signature.body, scope),
    '}',
    'out:;',
    leave.returning(write(signature.result, scope)),
  ];
  return [
    `${cType(signature.returns)} ${name}(${declared}) {`,
    signature.onOneLine ? body.join(' ') : body.join('\n'),
    '}',
    `${cType(signature.returns)} (*volatile ${name}_pointer)(${types}) = ${name};`,
  ].join('\n');
};

/** The program as C. */
export const sourceOf = ({ functions, main, exitCode }: RandomProgram): string => {
  const callable = functions.map((signature, i) => ({ name: `f${i}`, signature }));
  const mainScope: Scope = {
    ...GLOBALS,
    callable,
    inLoop: false,
    leave: { returning: (value) => `return ${as('int', value)} & 127;`, label: 'out' },
  };
  return [
    PRELUDE,
    ...functions.map((signature, i) => writeFunction(signature, i, callable.slice(0, i))),
    'int main(void) {',
    '{',
    ...createWriter().block(main, mainScope),
    '}',
    'out:',
    'printf("%d %.9g %lld %lld", counter, shown(ratio), table[1], total);',
    mainScope.leave.returning(write(exitCode, mainScope)),
    '}',
    '',
  ].join('\n');
};
