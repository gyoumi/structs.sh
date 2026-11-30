import AnimationProducer from '../../common/AnimationProducer';
import GraphicalSortsElement from '../data-structure/GraphicalSortsElement';
import { highlightItemRunners, swapRunners } from './sortsRunners';

export default class SortsAnimationProducer extends AnimationProducer {
  public highlightItem(item: GraphicalSortsElement, color: string, labelColor: string = color) {
    highlightItemRunners(item, color, labelColor).forEach((runner) =>
      this.addSequenceAnimation(runner)
    );
  }

  public highlightBoxes(
    array: GraphicalSortsElement[],
    colour: string,
    labelColour: string = colour
  ) {
    array.forEach((x) => {
      this.highlightItem(x, colour, labelColour);
    });
  }

  public swap(
    from: GraphicalSortsElement,
    fromIndex: number,
    to: GraphicalSortsElement,
    toIndex: number
  ) {
    swapRunners(from, fromIndex, to, toIndex).forEach((runner) =>
      this.addSequenceAnimation(runner)
    );
  }
}
