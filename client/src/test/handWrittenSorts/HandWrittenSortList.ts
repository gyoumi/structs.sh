import type AnimationProducer from '@/visualiser-src/common/AnimationProducer';
import GraphicalSortList from '@/visualiser-src/sorting-visualiser/data-structure/GraphicalSorts';
import { bubbleSort } from './bubble';
import { insertionSort } from './insertion';
import { mergeSort } from './merge';
import { quickSort } from './quick';
import { selectionSort } from './selection';

/** The sorting page as it was before it ran sorting.c, for tests to compare today's page with. */
export default class HandWrittenSortList extends GraphicalSortList {
  public validateOperation(): string {
    return '';
  }

  public bubble(): AnimationProducer {
    return bubbleSort(this.elementList);
  }

  public merge(): AnimationProducer {
    return mergeSort(this.elementList);
  }

  public insertion(): AnimationProducer {
    return insertionSort(this.elementList);
  }

  public quick(): AnimationProducer {
    return quickSort(this.elementList);
  }

  public selection(): AnimationProducer {
    return selectionSort(this.elementList);
  }
}
