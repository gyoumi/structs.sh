import AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import { SVG, Path } from '@svgdotjs/svg.js';
import GraphicalDataStructure from '@/visualiser-src/common/GraphicalDataStructure';
import { Documentation } from '@/visualiser-src/common/typedefs';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import type { ListOperation } from '@/Services/crumbs/crumbs';
import { injectIds } from '@/visualiser-src/common/helpers';
import { generateNumbers } from '@/visualiser-src/common/RandomNumGenerator';
import { refusalToOpen } from '@/visualiser-src/common/pageProgram';
import { type LinkedListOperation, openLinkedList } from '../c/linkedListProgram';
import GraphicalLinkedListNode from './GraphicalLinkedListNode';
import { drawPointerMarkers } from './pointerMarkers';
import { runListOperations } from './linkedListRun';
import LinkedListAnimationProducer from '../animation-producer/LinkedListAnimationProducer';
import LinkedListStepAnimationProducer from '../animation-producer/LinkedListStepAnimationProducer';
import type LinkedListRunAnimationProducer from '../animation-producer/LinkedListRunAnimationProducer';

const TOO_LONG = 'This list is too long to play that. Try a shorter one.';

// An linked list data structure containing all linked list operations.
// Every operation producers a LinkedListAnimationProducer, which an VisualiserController
// can then use to place SVG.Runners on a timeline to animate the operation.
export default class GraphicalLinkedList extends GraphicalDataStructure {
  private static documentation: Documentation = injectIds({
    prepend: {
      args: ['value'],
      description: 'Prepend a node containing the value.',
    },
    append: {
      args: ['value'],
      description: 'Append a node containing the value.',
    },
    insert: {
      args: ['value', 'index'],
      description: 'Insert a value at the given index.',
    },
    search: {
      args: ['value'],
      description: 'Search for a value in the linked list.',
    },
    delete: {
      args: ['index'],
      description: 'Delete a node by the index given.',
    },
    runOperations: {
      args: ['operations'],
      description: 'Runs the inserts and deletes in order, on one timeline.',
      menu: 'hidden',
    },
  });

  public get data(): number[] {
    const data: number[] = [];
    let curr: GraphicalLinkedListNode | null = this.head;
    while (curr != null) {
      data.push(curr.data.value);
      curr = curr.next;
    }
    return data;
  }

  public load(data: number[]): void {
    const numbers = data;
    this.length = numbers.length;
    const producer = new LinkedListAnimationProducer();
    let currNode = null;
    if (numbers.length > 0) producer.initialiseHead(this.headPointer);
    for (let i = 0; i < numbers.length; i += 1) {
      const newNode = GraphicalLinkedListNode.from(numbers[i]);
      producer.createNodeAt(i, newNode, i + 1);
      if (currNode === null) {
        this.head = newNode;
      } else {
        currNode.next = newNode;
        producer.linkLastToNew(currNode);
      }
      currNode = newNode;
    }
  }

  public headPointer: Path;

  public head: GraphicalLinkedListNode | null = null;

  public length: number = 0;

  constructor() {
    super();
    this.headPointer = GraphicalLinkedListNode.newHeadPointer();

    drawPointerMarkers();
  }

  /**
   * The page's operations run linked_list.c, so they can't run in a browser that
   * can't open it, or on a list too long to record.
   */
  public validateOperation(command: string, args: string[]): string {
    if (command === 'runOperations') return '';
    const refusal = refusalToOpen(openLinkedList);
    if (refusal !== '') return refusal;
    const operation = command as LinkedListOperation;
    const given = args.map(Number);
    if (operation === 'delete' && !this.holds(given[0])) return '';
    return openLinkedList().isTooLong(operation, this.data, ...given) ? TOO_LONG : '';
  }

  public prepend(value: number): AnimationProducer {
    return this.runInC('prepend', value);
  }

  public append(value: number): AnimationProducer {
    return this.runInC('append', value);
  }

  public insert(value: number, index: number): AnimationProducer {
    return this.runInC('insert', value, index);
  }

  public search(value: number): AnimationProducer {
    return this.runInC('search', value);
  }

  /** C would read through NULL for an index that isn't in the list, so the page plays nothing for one. */
  public delete(index: number): AnimationProducer {
    if (!this.holds(index)) return new LinkedListStepAnimationProducer(this);
    return this.runInC('delete', index);
  }

  private holds(index: number): boolean {
    return index >= 0 && index < this.length;
  }

  /** Shows the operation's code and plays one run of it. */
  private runInC(operation: LinkedListOperation, ...args: number[]): AnimationProducer {
    const program = openLinkedList();
    const producer = new LinkedListStepAnimationProducer(this);
    producer.renderCode(program.code(operation));
    producer.play(program.run(operation, this.data, ...args));
    return producer;
  }

  public runOperations(operations: ListOperation[]): LinkedListRunAnimationProducer {
    return runListOperations(this, operations);
  }

  public generate(): void {
    const numbers = generateNumbers();
    this.load(numbers);
  }

  public reset(): void {
    SVG(getCanvasTarget().canvas).clear();

    this.head = null;
    this.length = 0;

    this.headPointer = GraphicalLinkedListNode.newHeadPointer();

    drawPointerMarkers();
  }

  public get documentation() {
    return GraphicalLinkedList.documentation;
  }
}
