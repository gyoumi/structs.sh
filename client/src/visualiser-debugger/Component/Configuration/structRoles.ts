import { assertNever } from '@/ui/useMachine';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import {
  BinaryTreeAnnotation,
  DataStructureAnnotation,
  DataStructureType,
  LinkedListAnnotation,
  PossibleLinkedListAnnotation,
  StackVariableRole,
  StructRole,
  UserAnnotation,
} from '../../Types/annotationType';
import {
  isNativeTypeName,
  isPointerType,
  isStructTypeName,
  MemoryValue,
  ProgramState,
} from '../../Types/programState';

export const findLinkedListFieldCandidates = (
  type: TypeDeclaration
): PossibleLinkedListAnnotation | null => {
  const { typeName } = type;
  if (!type.fields || !isStructTypeName(typeName)) return null;

  const possible: PossibleLinkedListAnnotation = {
    typeName,
    possibleValues: [],
    possibleNexts: [],
  };
  type.fields.forEach((field) => {
    if (isNativeTypeName(field.typeName)) {
      possible.possibleValues.push({ name: field.name, typeName: field.typeName });
    }
    if (
      isPointerType(field.typeName) &&
      isStructTypeName(field.typeName.slice(0, -1)) &&
      field.typeName.includes(typeName)
    ) {
      possible.possibleNexts.push({ name: field.name, typeName: field.typeName });
    }
  });
  return possible.possibleValues.length >= 1 && possible.possibleNexts.length >= 1
    ? possible
    : null;
};

const linkedList = (type: TypeDeclaration): LinkedListAnnotation | null => {
  const possible = findLinkedListFieldCandidates(type);
  if (possible === null) return null;
  return {
    typeName: possible.typeName,
    type: DataStructureType.LinkedList,
    value: possible.possibleValues[0],
    next: possible.possibleNexts[0],
  };
};

const binaryTree = ({ typeName, tree }: TypeDeclaration): BinaryTreeAnnotation | null => {
  if (tree === undefined || !isStructTypeName(typeName)) return null;
  const { values, links, found } = tree;
  const value = values.find(({ name }) => name === found?.value) ?? values[0];
  const left = links.find(({ name }) => name === found?.left) ?? links[0];
  const right = links.find(({ name }) => name === found?.right) ?? links[1];
  return { typeName, type: DataStructureType.BinaryTree, value, left, right };
};

/** The struct drawn as `role`, with its first choice of fields. Null: it can't be. */
export const annotationFor = (
  type: TypeDeclaration,
  role: StructRole
): DataStructureAnnotation | null => {
  switch (role) {
    case StructRole.LinkedList:
      return linkedList(type);
    case StructRole.BinaryTree:
      return binaryTree(type);
    case StructRole.Empty:
      return null;
    default:
      return assertNever(role);
  }
};

/** What a struct is drawn as when the program is compiled. Null: not drawn. */
export const defaultAnnotation = (type: TypeDeclaration): DataStructureAnnotation | null =>
  type.tree?.found ? binaryTree(type) : linkedList(type);

export const roleOf = (annotation: DataStructureAnnotation | undefined): StructRole => {
  if (annotation === undefined) return StructRole.Empty;
  switch (annotation.type) {
    case DataStructureType.LinkedList:
      return StructRole.LinkedList;
    case DataStructureType.BinaryTree:
      return StructRole.BinaryTree;
    default:
      return assertNever(annotation);
  }
};

const POINTER_TO_STRUCT =
  /^(?:(?:const|volatile) )*(struct .+?) \*(?: ?(?:const|volatile|restrict))*$/;

/** What a pointer variable's name is drawn beside: a list's node, or a tree's. */
export const pointerRole = (
  { typeName, value }: MemoryValue,
  heap: ProgramState['heap'],
  { typeAnnotation }: UserAnnotation
): StackVariableRole => {
  const pointee =
    POINTER_TO_STRUCT.exec(typeName)?.[1] ??
    Object.values(heap).find(({ addr }) => addr === value)?.typeName;
  const annotation = pointee === undefined ? undefined : typeAnnotation[pointee];
  const drawn = annotation ? [annotation] : Object.values(typeAnnotation);
  const isTree = ({ type }: DataStructureAnnotation) => type === DataStructureType.BinaryTree;
  return drawn.length > 0 && drawn.every(isTree)
    ? StackVariableRole.BinaryTreePointer
    : StackVariableRole.LinkedListPointer;
};
