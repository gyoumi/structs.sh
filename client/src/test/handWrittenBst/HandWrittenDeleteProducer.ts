import BSTAnimationProducer from '@/visualiser-src/binary-search-tree-visualiser/animation-producer/BSTAnimationProducer';
import { deleteCodeSnippet } from './codeSnippets';

// BSTDeleteAnimationProducer before step 3 (see HandWrittenBST.ts), unchanged.

export default class HandWrittenDeleteProducer extends BSTAnimationProducer {
  public renderDeleteCode(): void {
    this.renderCode(deleteCodeSnippet);
  }
}
