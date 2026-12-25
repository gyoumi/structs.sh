// TODO: should an explicit 'null' be includded in addresses? Or should it map to 0x00
export type Addr = `0x${string}`;
export type Name = string;

export type IntType = {
  typeName: 'int';
};

export type FloatType = {
  typeName: 'float';
};

export type DoubleType = {
  typeName: 'double';
};

export type CharType = {
  typeName: 'char';
};

export type StructType = {
  typeName: `struct ${string}`;
  fields: Record<Name, NativeType>;
};

export type PointerType = {
  typeName: `${string}*`;
  innerType: NativeType;
};

export type ArrayType = {
  typeName: `${string}[]`;
  innerType: NativeType;
};

export type NativeType =
  | IntType
  | FloatType
  | DoubleType
  | CharType
  | StructType
  | PointerType
  | ArrayType;

export type RecordedValue =
  | number
  | string
  | null
  | RecordedValue[]
  | { [field: Name]: RecordedValue };

export type MemoryValue = { addr: string; typeName: string; value: RecordedValue };
export type NativeTypeName = NativeType['typeName'];

export type Stack = Record<Name, MemoryValue>;
export type HeapStruct = {
  addr: string;
  typeName: string;
  /** `unset` marks a field nothing has been written to since it was allocated. */
  value: Record<Name, { typeName: string; value: RecordedValue; unset?: true }>;
};
export type Heap = Record<Addr, HeapStruct>;

/** A function waiting for a call it made, as it was at its latest step. */
export type Caller = { variables: Stack; caller: Caller | null };

export type ProgramState = {
  location: {
    fileName: string;
    lineText: string;
    lineNumber: number;
    function: string;
  };
  /** The variables of the function it's in. */
  variables: Stack;
  /** Null or left out in the function the run starts in. */
  caller?: Caller | null;
  heap: Heap;
};

export const isStructTypeName = (typeName: string): typeName is StructType['typeName'] =>
  typeName.startsWith('struct ');

export const isPointerType = (typeName: string): typeName is PointerType['typeName'] =>
  typeName.endsWith('*');

export const isArrayType = (typeName: string): typeName is ArrayType['typeName'] =>
  typeName.endsWith('[]');

export const isNativeTypeName = (typeName: string): typeName is NativeTypeName =>
  typeName === 'int' ||
  typeName === 'float' ||
  typeName === 'double' ||
  typeName === 'char' ||
  isStructTypeName(typeName) ||
  isPointerType(typeName) ||
  isArrayType(typeName);

export const INITIAL_PROGRAM_STATE: ProgramState = {
  location: {
    fileName: '',
    lineText: '',
    lineNumber: 0,
    function: '',
  },
  variables: {},
  heap: {},
};

export function isInitialProgramState(state: ProgramState): boolean {
  return (
    state.location.fileName === '' &&
    state.location.lineText === '' &&
    state.location.lineNumber === 0 &&
    state.location.function === '' &&
    Object.keys(state.variables).length === 0 &&
    Object.keys(state.heap).length === 0
  );
}
