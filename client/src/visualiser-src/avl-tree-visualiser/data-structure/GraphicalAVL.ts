import { Documentation } from '@/visualiser-src/common/typedefs';
import { injectIds } from '@/visualiser-src/common/helpers';
import GraphicalBSTNode from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalBSTNode';
import GraphicalSearchTree from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalSearchTree';
import GraphicalTreeGenerate from '@/visualiser-src/binary-search-tree-visualiser/data-structure/GraphicalTreeGenerate';
import AVLStepAnimationProducer from '../animation-producer/AVLStepAnimationProducer';
import { openAvl } from '../c/avlProgram';

/** The AVL page, running avl.c for every operation. */
class GraphicalAVL extends GraphicalSearchTree {
  private static documentation: Documentation = injectIds({
    insert: {
      args: ['value'],
      description:
        'Executes standard AVL insertion to add a new node with the given value into the tree.',
    },
    delete: {
      args: ['value'],
      description:
        'Executes standard AVL deletion to remove the node with the given value from the tree.',
    },
    inorderTraversal: {
      args: [],
      description: 'Executes an inorder traversal on the tree.',
    },
    preorderTraversal: {
      args: [],
      description: 'Executes a preorder traversal on the tree.',
    },
    postorderTraversal: {
      args: [],
      description: 'Executes a postorder traversal on the tree.',
    },
    insertAll: {
      args: ['keys'],
      description: 'Inserts the values in order into an empty AVL tree, on one timeline.',
      menu: 'hidden',
    },
  });

  protected open() {
    return openAvl();
  }

  protected createProducer(): AVLStepAnimationProducer {
    return new AVLStepAnimationProducer(this);
  }

  public generate(): void {
    this.root = GraphicalTreeGenerate.generate<GraphicalBSTNode>(GraphicalBSTNode.from);
  }

  public get documentation() {
    return GraphicalAVL.documentation;
  }

  /** Rebuilds the values into a balanced tree if inserting them in order doesn't give one. */
  public load(data: number[]): void {
    this.root = GraphicalTreeGenerate.loadTree<GraphicalBSTNode>(GraphicalBSTNode.from, data, true);
  }
}

export default GraphicalAVL;
