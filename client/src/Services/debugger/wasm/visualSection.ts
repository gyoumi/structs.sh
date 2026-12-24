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
};

export type VisualOperation = {
  function: string;
  label: string;
  /** The arguments the user gives, in order. */
  arguments: { name: string; type: 'int' }[];
  /** The root's place among the function's parameters, from 0. */
  rootAt: number;
  /** The function's definition as written, without `//@structs` lines. */
  code: string;
  /** `lines[i]` is the source line that line `i + 1` of `code` came from. */
  lines: number[];
};

/** The `structs.visual` section the instrumenter writes from `//@structs` annotations. */
export type VisualSection = {
  tree: VisualTree | null;
  list: VisualList | null;
  root: string | null;
  /** The function that makes an empty structure and returns its root. */
  start: string | null;
  operations: VisualOperation[];
};

export const readVisualSection = (module: WebAssembly.Module): VisualSection | null => {
  const [section] = WebAssembly.Module.customSections(module, 'structs.visual');
  return section ? JSON.parse(new TextDecoder().decode(section)) : null;
};
