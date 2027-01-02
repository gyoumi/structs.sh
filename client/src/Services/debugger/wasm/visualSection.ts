import { type DebugType, readDebugSection, resolveType } from './debugSection';
import { createTypeTable } from './typeTable';

/** What `//@structs tree(...)` names: the node's struct and the field for each part. */
export type VisualTree = {
  /** The struct's own name, seen through typedefs, as heap entries' `typeName` has it. */
  struct: string;
  value: string;
  left: string;
  right: string;
};

/** What `//@structs list(...)` names, as VisualTree does for a tree. */
export type VisualList = {
  struct: string;
  value: string;
  next: string;
  /** Every name the program has for a pointer to the struct, such as `struct node *` and `Node *`. */
  pointers: string[];
};

/** What `//@structs array(...)` names: the wrapper struct and its `data` and `size` fields. */
export type VisualArray = {
  struct: string;
  data: string;
  size: string;
  /** The field that points to a second array, with as many elements as `data` has. */
  state: string | null;
};

/** How each Wasm parameter of an operation is supplied when `openSession` calls it. */
export type VisualParam = 'root' | 'data' | 'size' | 'int';

export type VisualOperation = {
  function: string;
  label: string;
  /** The arguments the user gives, in order. */
  arguments: { name: string; type: 'int' }[];
  /** The root's place among the function's parameters, from 0, or null if it takes no root. */
  rootAt: number | null;
  /** The function's Wasm parameters, in order. */
  params: VisualParam[];
  /** The function's definition as written, without `//@structs` lines. */
  code: string;
  /** `lines[i]` is the source line that line `i + 1` of `code` came from. */
  lines: number[];
};

/** The `structs.visual` section the instrumenter writes from `//@structs` annotations. */
export type VisualSection = {
  tree: VisualTree | null;
  list: VisualList | null;
  array: VisualArray | null;
  root: string | null;
  /** The function that makes an empty structure and returns its root. */
  start: string | null;
  operations: VisualOperation[];
};

/** The section as the instrumenter writes it. */
type WrittenSection = Omit<VisualSection, 'list'> & { list: Omit<VisualList, 'pointers'> | null };

const pointersTo = (struct: string, types: DebugType[]): string[] => {
  const pointers = types.filter((_, index) => {
    const pointer = resolveType(types, index);
    if (pointer.kind !== 'pointer' || pointer.to === null) return false;
    const target = resolveType(types, pointer.to);
    return target.kind === 'struct' && target.name === struct;
  });
  return [...new Set(pointers.map(({ name }) => name))];
};

export const readVisualSection = (module: WebAssembly.Module): VisualSection | null => {
  const [section] = WebAssembly.Module.customSections(module, 'structs.visual');
  if (!section) return null;
  const written: WrittenSection = JSON.parse(new TextDecoder().decode(section));
  if (!written.list) return { ...written, list: null };
  const { types } = createTypeTable(readDebugSection(module).types);
  return {
    ...written,
    list: { ...written.list, pointers: pointersTo(written.list.struct, types) },
  };
};
