import { UserAnnotation, DataStructureType } from '../../../Types/annotationType';
import { Addr, HeapValue, Name, ProgramState, RecordedValue } from '../../../Types/programState';
import { assertUnreachable } from '../Util/util';

export type LinkedListNode = {
  uid: Addr;
  data: RecordedValue;
  next: Addr;
};

type Fields = Record<Name, RecordedValue>;

const isFields = (value: RecordedValue): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whether a value is a pointer. A number is never text that starts with `0x`. */
const isAddr = (value: RecordedValue): value is Addr =>
  typeof value === 'string' && value.startsWith('0x');

/** The structs at a heap entry's address: its own, and those that it starts with. */
function structsAt(entry: HeapValue): { typeName: string; fields: Fields }[] {
  // An entry's own fields each have a type name too. Those further in are just values.
  const own = Object.entries(entry.value as Record<Name, { value: RecordedValue }>);
  let fields: Fields = Object.fromEntries(own.map(([name, { value }]) => [name, value]));
  const structs = [{ typeName: entry.typeName, fields }];

  for (let start = entry.startsWith; start; start = start.startsWith) {
    let value = fields[start.field];
    while (Array.isArray(value)) [value] = value;
    if (!isFields(value)) break;
    fields = value;
    structs.push({ typeName: start.typeName, fields });
  }
  return structs;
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
          structsAt(heapValue).forEach(({ typeName, fields }) => {
            if (typeName !== linkedListAnnotation.typeName) return;
            const { name } = linkedListAnnotation.value;
            const next = fields[linkedListAnnotation.next.name];
            // Another struct can have the same name, such as one declared in a block.
            if (!Object.hasOwn(fields, name) || !isAddr(next)) return;
            linkedList.push({ uid: uid as Addr, data: fields[name], next });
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
