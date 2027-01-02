import { Documentation } from '@/visualiser-src/common/typedefs';
import { injectIds } from '@/visualiser-src/common/helpers';
import type BSTStepAnimationProducer from '../animation-producer/BSTStepAnimationProducer';
import { openBst } from '../c/bstProgram';
import GraphicalBSTNode from './GraphicalBSTNode';
import GraphicalSearchTree from './GraphicalSearchTree';
import GraphicalTreeGenerate from './GraphicalTreeGenerate';

/** The BST page, running bst.c for every operation. */
class GraphicalBST extends GraphicalSearchTree<'rotate_left' | 'rotate_right'> {
  private static documentation: Documentation = injectIds({
    insert: {
      args: ['value'],
      description:
        'Executes standard insertion to add a new node with the given value into the tree.',
    },
    delete: {
      args: ['value'],
      description: 'Executes a deletion on the node with the given value',
    },
    rotateLeft: {
      args: ['value'],
      description: 'Executes a left rotation on the node with the given value.',
    },
    rotateRight: {
      args: ['value'],
      description: 'Executes a right rotation on the node with the given value.',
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
      description: 'Inserts the values in order into an empty tree, on one timeline.',
      menu: 'hidden',
    },
  });

  protected open() {
    return openBst();
  }

  /** C would read through NULL for a rotation it can't do, so the page plays nothing for one. */
  public rotateLeft(input: number): BSTStepAnimationProducer {
    return this.runAll('rotate_left', this.getNode(input)?.right ? [[input]] : []);
  }

  public rotateRight(input: number): BSTStepAnimationProducer {
    return this.runAll('rotate_right', this.getNode(input)?.left ? [[input]] : []);
  }

  public generate(): void {
    this.root = GraphicalTreeGenerate.generate<GraphicalBSTNode>(GraphicalBSTNode.from);
  }

  public getNode(input: number): GraphicalBSTNode | null {
    let node = this.root;
    while (node !== null && node.value !== input) {
      node = input < node.value ? node.left : node.right;
    }
    return node;
  }

  public get documentation() {
    return GraphicalBST.documentation;
  }

  public load(data: number[]): void {
    this.root = GraphicalTreeGenerate.loadTree<GraphicalBSTNode>(GraphicalBSTNode.from, data);
  }
}

export default GraphicalBST;
