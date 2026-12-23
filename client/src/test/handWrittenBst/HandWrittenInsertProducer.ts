import BSTInsertAnimationProducer from '@/visualiser-src/binary-search-tree-visualiser/animation-producer/BSTInsertAnimationProducer';
import { insertCodeSnippet } from './codeSnippets';

// BSTInsertAnimationProducer's renderInsertCode before step 3 (see
// HandWrittenBST.ts), unchanged.

export default class HandWrittenInsertProducer extends BSTInsertAnimationProducer {
  public renderInsertCode(): void {
    this.renderCode(insertCodeSnippet);
  }
}
