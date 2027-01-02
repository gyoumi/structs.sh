import BSTStepAnimationProducer from '../../binary-search-tree-visualiser/animation-producer/BSTStepAnimationProducer';

/** Plays an AVL tree's steps as the BST's are played, and counts its rotations too. */
export default class AVLStepAnimationProducer extends BSTStepAnimationProducer {
  protected get stepCounters(): Record<string, number> {
    return { rotations: this.rotations, nodesPassed: this.nodesPassed };
  }
}
