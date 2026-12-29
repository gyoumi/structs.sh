import {
  DataStructureType,
  LinkedListAnnotation,
  UserAnnotation,
} from '../../../Types/annotationType';
import { Addr, HeapValue, Name, ProgramState, RecordedValue } from '../../../Types/programState';
import { assertUnreachable } from '../Util/util';

export type LinkedListNode = {
  uid: Addr;
  data: RecordedValue;
  next: Addr;
};

type Fields = Record<Name, RecordedValue>;
/** An entry's own fields each have a type name too. Those further in are just values. */
type EntryFields = Record<Name, { value: RecordedValue }>;

const firstElement = (value: RecordedValue): RecordedValue =>
  Array.isArray(value) ? firstElement(value[0]) : value;

/**
 * Adds the list nodes at a heap entry's address: its own struct, and those that
 * it starts with. Another struct can have a node's name, such as one declared
 * in a block, so it's only one if it has a node's fields too.
 */
const addNodes = (
  nodes: LinkedListNode[],
  uid: Addr,
  entry: HeapValue,
  { typeName, value, next }: LinkedListAnnotation
) => {
  const addNode = (data?: RecordedValue, to?: RecordedValue) => {
    if (data !== undefined && to !== undefined) nodes.push({ uid, data, next: to as Addr });
  };
  const ownField = (name: Name) => (entry.value as EntryFields)[name]?.value;

  if (entry.typeName === typeName) addNode(ownField(value.name), ownField(next.name));
  let inner: Fields | null = null;
  for (let start = entry.startsWith; start; start = start.startsWith) {
    inner = firstElement(inner ? inner[start.field] : ownField(start.field)) as Fields;
    if (start.typeName === typeName) addNode(inner[value.name], inner[next.name]);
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
