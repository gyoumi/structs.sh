import type { Text } from '@svgdotjs/svg.js';
import BSTAnimationProducer from '@/visualiser-src/binary-search-tree-visualiser/animation-producer/BSTAnimationProducer';
import type { NameSpot } from './nameSpots';

/** The BST page's motions, and pointer names that keep time with the nodes. */
export default class ForestAnimationProducer extends BSTAnimationProducer {
  public showName(name: Text): void {
    this.addSequenceAnimation(name.animate(400).attr({ opacity: 1 }));
  }

  public moveName(name: Text, { x, y }: NameSpot): void {
    this.addSequenceAnimation(name.animate(400).attr({ x, y }));
  }

  public hideName(name: Text): void {
    this.addSequenceAnimation(name.animate(400).attr({ opacity: 0 }));
  }
}
