/** A type, named the way C writes a type on its own: `int`, `struct node *`, `int [3]`. */
export type DebugType =
  | { kind: 'int'; name: string; size: number; signed: boolean }
  | { kind: 'float'; name: string; size: number }
  | { kind: 'pointer'; name: string; size: number; to: number | null }
  | {
      kind: 'struct';
      name: string;
      size: number;
      /** A bit-field also has its first bit from the struct's start, and its width. */
      fields: {
        name: string;
        type: number;
        offset: number;
        bitOffset?: number;
        bitSize?: number;
      }[];
    }
  | { kind: 'array'; name: string; size: number; of: number; count: number }
  | { kind: 'typedef' | 'qualified'; name: string; size: number; to: number | null }
  | { kind: 'other'; name: string; size: number };

export type DebugSection = {
  /** The C names of the functions `structs.enter` reports. */
  functions: string[];
  /** Each statement `structs.line` reports: its line and the variables in scope. */
  statements: {
    line: number;
    /** It's only the jump on a branch's closing brace, over its `else`, so it isn't a step. */
    onlyJumps?: true;
    /** Innermost scope first. `offset` is from the call's frame base. */
    variables: { name: string; type: number; offset: number }[];
  }[];
  types: DebugType[];
};

/** `isChar` is for plain `char`: `signed char` and `unsigned char` are usually small numbers. */
export type TreeField = { name: string; typeName: string; isChar: boolean };

/** How a struct could be drawn as a tree. */
export type TreeOptions = {
  /** Fields that can be the value: numbers, `char`, enums, `_Bool` and arrays of `char`. */
  values: TreeField[];
  /** Fields that point to the struct itself. */
  links: TreeField[];
  /** What findTrees picked, or null when it's not a tree node by itself. */
  found: { value: string; left: string; right: string } | null;
};

/** What a node can show when the struct is drawn as a list. */
export type ListOptions = {
  /** Numbers, `char`, enums, `_Bool`, arrays of `char`, pointers and structs. */
  values: TreeField[];
  /** The name of the one to show unless the user picks another. */
  value: string;
};

export type TypeDeclaration = {
  typeName: string;
  fields: { name: string; typeName: string }[];
  /** The fields that point to the struct or union itself. Only for one that has any. */
  links?: string[];
  /** Only for a struct that has `links`. */
  list?: ListOptions;
  /** Only for a struct that could be drawn as a tree. */
  tree?: TreeOptions;
};

const EMPTY: DebugSection = { functions: [], statements: [], types: [] };

export const readDebugSection = (module: WebAssembly.Module): DebugSection => {
  const [section] = WebAssembly.Module.customSections(module, 'structs.debug');
  return section ? JSON.parse(new TextDecoder().decode(section)) : EMPTY;
};

/** The index of the type `index` is, seen through typedefs and qualifiers. */
export const resolveTypeIndex = (types: DebugType[], index: number): number => {
  const type = types[index];
  if ((type.kind === 'typedef' || type.kind === 'qualified') && type.to !== null) {
    return resolveTypeIndex(types, type.to);
  }
  return index;
};

/** The type `index` is, seen through typedefs and qualifiers. */
export const resolveType = (types: DebugType[], index: number): DebugType =>
  types[resolveTypeIndex(types, index)];

export const isAnonymousStruct = (struct: { name: string }) => struct.name.includes('{');

export const unqualifiedType = (types: DebugType[], index: number): DebugType => {
  const type = types[index];
  return type.kind === 'qualified' && type.to !== null ? unqualifiedType(types, type.to) : type;
};

type Struct = Extract<DebugType, { kind: 'struct' }>;

/** The fields that point to the struct itself, seen through typedefs and qualifiers. */
export const selfLinks = (types: DebugType[], struct: Struct): Struct['fields'] => {
  const index = types.indexOf(struct);
  return struct.fields.filter((field) => {
    const type = resolveType(types, field.type);
    return (
      type.kind === 'pointer' && type.to !== null && resolveTypeIndex(types, type.to) === index
    );
  });
};

const structOf = (types: DebugType[], index: number | null): DebugType | null => {
  const type = index === null ? null : types[index];
  if (type?.kind === 'typedef' || type?.kind === 'qualified') return structOf(types, type.to);
  return type?.kind === 'struct' ? type : null;
};

/**
 * The named struct types, and typedefs of them, that the program's variables
 * use directly or through pointers, arrays and fields.
 */
export const structDeclarations = (debug: DebugSection): TypeDeclaration[] => {
  const { types } = debug;
  const seen = new Set<number>();
  const declarations: TypeDeclaration[] = [];
  const visit = (index: number | null) => {
    if (index === null || seen.has(index)) return;
    seen.add(index);
    const type = types[index];
    const struct = structOf(types, index);
    const named = type.kind === 'typedef' || (type.kind === 'struct' && !isAnonymousStruct(type));
    if (struct?.kind === 'struct' && named) {
      const links = selfLinks(types, struct).map(({ name }) => name);
      declarations.push({
        typeName: type.name,
        fields: struct.fields.map((field) => ({
          name: field.name,
          typeName: types[field.type].name,
        })),
        ...(links.length > 0 ? { links } : {}),
      });
    }
    if (type.kind === 'pointer' || type.kind === 'typedef' || type.kind === 'qualified') {
      visit(type.to);
    } else if (type.kind === 'array') {
      visit(type.of);
    } else if (type.kind === 'struct') {
      type.fields.forEach((field) => visit(field.type));
    }
  };
  debug.statements.forEach((statement) =>
    statement.variables.forEach((variable) => visit(variable.type))
  );
  return declarations;
};
