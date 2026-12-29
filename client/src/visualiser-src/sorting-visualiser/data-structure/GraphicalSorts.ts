import { SVG } from '@svgdotjs/svg.js';
import AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import { Documentation } from '@/visualiser-src/common/typedefs';
import GraphicalDataStructure from '@/visualiser-src/common/GraphicalDataStructure';
import { injectIds } from '@/visualiser-src/common/helpers';
import { getCanvasTarget } from '@/visualiser-src/common/canvasTarget';
import { refusalToOpen } from '@/visualiser-src/common/pageProgram';
import { generateNumbers } from '@/visualiser-src/common/RandomNumGenerator';
import GraphicalSortsElement from './GraphicalSortsElement';
import SortsCreateAnimationProducer from '../animation-producer/SortsCreateAnimationProducer';
import SortsStepAnimationProducer from '../animation-producer/SortsStepAnimationProducer';
import { openSorting, type SortingOperation } from '../c/sortingProgram';
import { mergeSortBounds, quickSortBounds } from '../util/helpers';

const TOO_LONG = 'This array is too long to sort here. Try a shorter one.';

/** The C function each of the page's sorts runs. */
const SORTS: Partial<Record<string, SortingOperation>> = {
  bubble: 'bubble_sort',
  merge: 'run_merge_sort',
  insertion: 'insertionSort',
  selection: 'selection_sort',
  quick: 'run_quicksort',
};

/** The sorting page, running sorting.c for every sort. */
export default class GraphicalSortList extends GraphicalDataStructure {
  public elementList: GraphicalSortsElement[] = [];

  private static documentation: Documentation = injectIds({
    append: {
      args: ['values'],
      description: 'Add element to list of elements to sort',
      noTimeline: true,
    },
    delete: {
      args: ['values'],
      description: 'Delete elements from list of elements to sort',
      noTimeline: true,
    },
    bubble: {
      args: [],
      description: 'Bubble Sort',
    },
    merge: {
      args: [],
      description: 'Merge Sort',
    },
    insertion: {
      args: [],
      description: 'Insertion Sort',
    },
    selection: {
      args: [],
      description: 'Selection sort',
    },
    quick: {
      args: [],
      description: 'Quick Sort',
    },
  });

  public get data(): number[] {
    const data: number[] = [];
    this.elementList.forEach((element) => {
      data.push(element.data.value);
    });
    return data;
  }

  public append(values: number[]): AnimationProducer {
    const producer = new SortsCreateAnimationProducer();
    values.forEach((value) => {
      const element = GraphicalSortsElement.from(value);
      producer.addBlock(value, this.elementList.length, element);
      this.elementList.push(element);
    });
    return producer;
  }

  public delete(values: number[]): AnimationProducer {
    const producer = new SortsCreateAnimationProducer();
    const listValues = this.elementList
      .map((element) => element.data.value)
      .filter((x) => !values.includes(x));

    // Clear the canvas, and re-insert the existing values in the list into the canvas
    SVG(getCanvasTarget().canvas).clear();
    this.elementList = [];
    this.append(listValues);

    return producer;
  }

  /** The sorts run sorting.c, so they can't run in a browser that can't open it, or on an array too long to record. */
  public validateOperation(command: string): string {
    const operation = SORTS[command];
    if (operation === undefined) return '';
    const refusal = refusalToOpen(openSorting);
    if (refusal !== '') return refusal;
    return openSorting().isTooLong(operation, this.data) ? TOO_LONG : '';
  }

  public bubble(): AnimationProducer {
    return this.runInC('bubble_sort');
  }

  public merge(): AnimationProducer {
    return this.runInC('run_merge_sort');
  }

  public insertion(): AnimationProducer {
    return this.runInC('insertionSort');
  }

  public quick(): AnimationProducer {
    return this.runInC('run_quicksort');
  }

  public selection(): AnimationProducer {
    return this.runInC('selection_sort');
  }

  /** Shows the sort's code and plays its run on the array. */
  private runInC(operation: SortingOperation): AnimationProducer {
    const program = openSorting();
    const producer = new SortsStepAnimationProducer(this.elementList);
    const values = this.data;
    if (operation === 'run_merge_sort') {
      producer.setTargetBounds(mergeSortBounds(values, producer.drop));
    } else if (operation === 'run_quicksort') {
      producer.setTargetBounds(quickSortBounds(values));
    }
    producer.renderCode(program.code(operation));
    producer.play(program.run(operation, values));
    return producer;
  }

  public get documentation(): Documentation {
    return GraphicalSortList.documentation;
  }

  public generate(): void {
    const numbers = generateNumbers();
    this.append(numbers);
  }

  public load(data: number[]): void {
    this.append(data);
  }
}
