import { UserAnnotation, DataStructureType, isLinkedListNode } from '../../../Types/annotationType';
import { Addr, HeapValue, ProgramState, RecordedValue } from '../../../Types/programState';
import { assertUnreachable } from '../Util/util';

export type LinkedListNode = {
  uid: Addr;
  data: RecordedValue;
  next: Addr;
};

/** The structs at a heap entry's address: its own, and those that it starts with. */
function structsAt(entry: HeapValue): HeapValue[] {
  return entry.startsWith ? [entry, ...structsAt(entry.startsWith)] : [entry];
}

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
        Object.entries(programState.heap).forEach(([uid, heapValue]) => {
          structsAt(heapValue).forEach((struct) => {
            if (!isLinkedListNode(struct, linkedListAnnotation)) return;
            const fields = struct.value;
            linkedList.push({
              uid: uid as Addr,
              data: fields[linkedListAnnotation.value.name].value,
              next: fields[linkedListAnnotation.next.name].value as Addr,
            });
          });
        });
        break;
      }
      default: {
        assertUnreachable(linkedListAnnotation);
      }
    }
  });
  return linkedList;
}
