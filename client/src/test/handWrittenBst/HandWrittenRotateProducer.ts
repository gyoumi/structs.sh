import BSTAnimationProducer from '@/visualiser-src/binary-search-tree-visualiser/animation-producer/BSTAnimationProducer';
import { rotateLeftCodeSnippet, rotateRightCodeSnippet } from './codeSnippets';

// BSTRotateAnimationProducer before step 3 (see HandWrittenBST.ts), unchanged.

export default class HandWrittenRotateProducer extends BSTAnimationProducer {
  public renderRotateLeftCode(): void {
    this.renderCode(rotateLeftCodeSnippet);
  }

  public renderRotateRightCode(): void {
    this.renderCode(rotateRightCodeSnippet);
  }
}
