import GraphicalSortsElement from '../data-structure/GraphicalSortsElement';
import SortsAnimationProducer from './SortsAnimationProducer';
import { addBlockRunners } from './sortsRunners';

export default class SortsCreateAnimationProducer extends SortsAnimationProducer {
  /** Places `newBlock` at the end of the row and fades it in straight away, outside any sequence. */
  public addBlock(value: number, length: number, newBlock: GraphicalSortsElement) {
    addBlockRunners(value, length, newBlock);
  }
}
