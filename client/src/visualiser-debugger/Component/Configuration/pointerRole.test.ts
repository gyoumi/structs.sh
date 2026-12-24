import { describe, expect, it } from 'vitest';
import { DataStructureType, StackVariableRole, UserAnnotation } from '../../Types/annotationType';
import { pointerRole } from './structRoles';

const field = (name: string, typeName: string) => ({ name, typeName, isChar: false });

const TREE_AND_LIST: UserAnnotation = {
  stackAnnotation: {},
  typeAnnotation: {
    'struct tnode': {
      typeName: 'struct tnode',
      type: DataStructureType.BinaryTree,
      value: field('key', 'int'),
      left: field('left', 'struct tnode *'),
      right: field('right', 'struct tnode *'),
    },
    'struct list': {
      typeName: 'struct list',
      type: DataStructureType.LinkedList,
      value: { name: 'value', typeName: 'int' },
      next: { name: 'next', typeName: 'struct list *' },
    },
  },
};

describe('the role of a NULL pointer in a program with a tree and a list', () => {
  it.each([
    'struct tnode *',
    'const struct tnode *',
    'struct tnode * const',
    'struct tnode * restrict',
    'const struct tnode * volatile',
    'const volatile struct tnode * const restrict',
  ])('%s is a tree’s by its type', (typeName) => {
    expect(
      pointerRole({ addr: '0x10', typeName, value: '0x0' }, {}, TREE_AND_LIST),
      `${typeName} p = NULL: struct tnode is drawn as a tree`
    ).toBe(StackVariableRole.BinaryTreePointer);
  });

  it('struct list * is a list’s', () => {
    expect(
      pointerRole({ addr: '0x10', typeName: 'struct list *', value: '0x0' }, {}, TREE_AND_LIST)
    ).toBe(StackVariableRole.LinkedListPointer);
  });
});
