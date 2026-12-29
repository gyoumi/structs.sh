import {
  DataStructureType,
  LinkedListAnnotation,
  UserAnnotation,
} from '../../../Types/annotationType';
import {
  Addr,
  HeapValue,
  Name,
  ProgramState,
  RecordedValue,
  StructStart,
} from '../../../Types/programState';
import { assertUnreachable } from '../Util/util';

export type LinkedListNode = {
  uid: Addr;
  data: RecordedValue;
  next: Addr;
};

type Fields = Record<Name, RecordedValue>;
/** An entry's own fields each have a type name too. Those further in are just values. */
type EntryFields = Record<Name, { value: RecordedValue }>;

/** Whether a value is a pointer. A number is never text that starts with `0x`. */
const isAddr = (value: RecordedValue): value is Addr =>
  typeof value === 'string' && value.startsWith('0x');

const firstElement = (value: RecordedValue): RecordedValue =>
  Array.isArray(value) ? firstElement(value[0]) : value;

/** The values of `target`, one of the structs along an entry's `startsWith`. */
const startFields = (entry: HeapValue, target: StructStart) => {
  let value: RecordedValue = null;
  for (let start = entry.startsWith; start; start = start.startsWith) {
    value = firstElement(
      start === entry.startsWith
        ? (entry.value as EntryFields)[start.field].value
        : (value as Fields)[start.field]
    );
    if (start === target) break;
  }
  return value as Fields;
};

/**
 * Adds the list nodes at a heap entry's address: its own struct, and those that
 * it starts with. Most entries hold none, so its values are only read for one.
 * Another struct can have a node's name, such as one declared in a block.
 */
const addNodes = (
  nodes: LinkedListNode[],
  uid: Addr,
  entry: HeapValue,
  { typeName, value, next }: LinkedListAnnotation
) => {
  if (entry.typeName === typeName) {
    const fields = entry.value as EntryFields;
    const to = Object.hasOwn(fields, next.name) ? fields[next.name].value : null;
    if (Object.hasOwn(fields, value.name) && isAddr(to)) {
      nodes.push({ uid, data: fields[value.name].value, next: to });
    }
  }
  for (let start = entry.startsWith; start; start = start.startsWith) {
    const { fieldTypes } = start;
    if (
      start.typeName === typeName &&
      Object.hasOwn(fieldTypes, value.name) &&
      fieldTypes[value.name] === value.typeName &&
      Object.hasOwn(fieldTypes, next.name) &&
      fieldTypes[next.name] === next.typeName
    ) {
      const fields = startFields(entry, start);
      nodes.push({ uid, data: fields[value.name], next: fields[next.name] as Addr });
    }
  }
};

/** The list nodes on the heap, in heap order, for each linked list annotation. */
export function readLinkedListNodes(
  programState: ProgramState,
  annotation: UserAnnotation
): LinkedListNode[] {
  const linkedList: LinkedListNode[] = [];

  Object.entries(annotation.typeAnnotation).forEach(([_, linkedListAnnotation]) => {
    switch (linkedListAnnotation.type) {
      case DataStructureType.BinaryTree: {
        break;
      }
      case DataStructureType.LinkedList: {
        (Object.keys(programState.heap) as Addr[]).forEach((uid) =>
          addNodes(linkedList, uid, programState.heap[uid], linkedListAnnotation)
        );
        break;
      }
      default: {
        assertUnreachable(linkedListAnnotation);
      }
    }
  });
  return linkedList;
}
