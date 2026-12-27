import GenericGraphicalTreeNode, {
  GenericGraphicalTreeNodeData,
} from '@/visualiser-src/common/GenericGraphicalTreeNode';

export default class HandWrittenAVLNode extends GenericGraphicalTreeNode {
  private _height: number;

  private constructor(data: GenericGraphicalTreeNodeData) {
    super(data);
    this._height = 1;
  }

  public static from(input: number): HandWrittenAVLNode {
    return new HandWrittenAVLNode(GenericGraphicalTreeNode.createData(input));
  }

  public updateHeight() {
    if (this.left === null && this.right === null) {
      this.height = 1;
    } else if (this.left === null) {
      this.height = this.right!.height + 1;
    } else if (this.right === null) {
      this.height = this.left.height + 1;
    } else {
      this.height = Math.max(this.left.height, this.right.height) + 1;
    }
  }

  public get left(): HandWrittenAVLNode | null {
    return this._left as HandWrittenAVLNode | null;
  }

  public set left(left: HandWrittenAVLNode | null) {
    this._left = left;
  }

  public get right(): HandWrittenAVLNode | null {
    return this._right as HandWrittenAVLNode | null;
  }

  public set right(right: HandWrittenAVLNode | null) {
    this._right = right;
  }

  public get height() {
    return this._height;
  }

  public set height(height: number) {
    this._height = height;
  }

  public get balance() {
    if (this.left === null && this.right === null) {
      return 0;
    }
    if (this.left === null) {
      return -this.right!.height;
    }
    if (this.right === null) {
      return this.left.height;
    }
    return this.left.height - this.right.height;
  }
}
