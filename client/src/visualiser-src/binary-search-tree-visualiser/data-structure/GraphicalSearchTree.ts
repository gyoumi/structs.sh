import type { TreeStep } from '../../../Services/compiler/treeSteps';
import GraphicalDataStructure from '../../common/GraphicalDataStructure';
import { type PageProgram, refusalToOpen } from '../../common/pageProgram';
import BSTStepAnimationProducer from '../animation-producer/BSTStepAnimationProducer';
import type GraphicalBSTNode from './GraphicalBSTNode';
import type { BSTRoot } from './GraphicalBSTNode';

type SearchTreeOperation =
  | 'insert'
  | 'delete'
  | 'inorder_traversal'
  | 'preorder_traversal'
  | 'postorder_traversal';

/** A search tree page, running its C program for every operation. `Own` are the ones only it has. */
export default abstract class GraphicalSearchTree<Own extends string = never>
  extends GraphicalDataStructure
  implements BSTRoot
{
  public root: GraphicalBSTNode | null = null;

  /** Opens the page's program. Throws if the browser can't. */
  protected abstract open(): PageProgram<SearchTreeOperation | Own, TreeStep>;

  /** Plays the program's steps on this tree. */
  protected createProducer(): BSTStepAnimationProducer {
    return new BSTStepAnimationProducer(this);
  }

  /** Every operation runs the page's C, so none can run in a browser that can't open it. */
  public validateOperation(_command: string, _args: string[]): string {
    return refusalToOpen(() => this.open());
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
  protected runAll(
    operation: SearchTreeOperation | Own,
    runs: number[][]
  ): BSTStepAnimationProducer {
    const program = this.open();
    const producer = this.createProducer();
    producer.renderCode(program.code(operation));
    runs.forEach((args) => producer.play(program.run(operation, this.data, ...args)));
    return producer;
  }

  /** The values in preorder. */
  public get data(): number[] {
    const preorder = (node: GraphicalBSTNode | null): number[] =>
      node === null ? [] : [node.value, ...preorder(node.left), ...preorder(node.right)];
    return preorder(this.root);
  }
}
