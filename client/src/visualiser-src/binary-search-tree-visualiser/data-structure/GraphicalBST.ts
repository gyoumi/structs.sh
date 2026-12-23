import GraphicalDataStructure from '@/visualiser-src/common/GraphicalDataStructure';
import { Documentation } from '@/visualiser-src/common/typedefs';
import { injectIds } from '@/visualiser-src/common/helpers';
import BSTStepAnimationProducer from '../animation-producer/BSTStepAnimationProducer';
import { type BstOperation, openBst } from '../c/bstProgram';
import GraphicalBSTNode from './GraphicalBSTNode';
import GraphicalTreeGenerate from './GraphicalTreeGenerate';

/** The BST page, running bst.c for every operation. */
class GraphicalBST extends GraphicalDataStructure {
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

  public root: GraphicalBSTNode | null = null;

  /** Every operation runs bst.c, so none can run in a browser that can't open it. */
  public validateOperation(_command: string, _args: string[]): string {
    try {
      openBst();
      return '';
    } catch (error) {
      console.error(error);
      return 'Couldn’t load the C code. Try again.';
    }
  }

  public insert(input: number): BSTStepAnimationProducer {
    return this.runAll('insert', [[input]]);
  }

  public insertAll(values: number[]): BSTStepAnimationProducer {
    return this.runAll(
      'insert',
      values.map((value) => [value])
    );
  }

  public delete(input: number): BSTStepAnimationProducer {
    return this.runAll('delete', [[input]]);
  }

  /** C would read through NULL for a rotation it can't do, so the page plays nothing for one. */
  public rotateLeft(input: number): BSTStepAnimationProducer {
    return this.runAll('rotate_left', this.getNode(input)?.right ? [[input]] : []);
  }

  public rotateRight(input: number): BSTStepAnimationProducer {
    return this.runAll('rotate_right', this.getNode(input)?.left ? [[input]] : []);
  }

  public inorderTraversal(): BSTStepAnimationProducer {
    return this.runAll('inorder_traversal', [[]]);
  }

  public preorderTraversal(): BSTStepAnimationProducer {
    return this.runAll('preorder_traversal', [[]]);
  }

  public postorderTraversal(): BSTStepAnimationProducer {
    return this.runAll('postorder_traversal', [[]]);
  }

  /** Shows the operation's code, then plays one run of it per list of arguments, in turn. */
  private runAll(operation: BstOperation, runs: number[][]): BSTStepAnimationProducer {
    const program = openBst();
    const producer = new BSTStepAnimationProducer(this);
    producer.renderCode(program.code(operation));
    runs.forEach((args) => producer.play(program.run(operation, this.data, ...args)));
    return producer;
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

  public get data(): number[] {
    const data: number[] = [];

    this.saveInPreOrder(this.root, data);

    return data;
  }

  private saveInPreOrder(node: GraphicalBSTNode | null, data: number[]) {
    if (node == null) return;

    data.push(node.value);

    this.saveInPreOrder(node.left, data);

    this.saveInPreOrder(node.right, data);
  }

  public load(data: number[]): void {
    this.root = GraphicalTreeGenerate.loadTree<GraphicalBSTNode>(GraphicalBSTNode.from, data);
  }
}

export default GraphicalBST;
