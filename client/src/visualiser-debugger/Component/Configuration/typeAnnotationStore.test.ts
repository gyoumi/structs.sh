import { afterEach, describe, expect, it } from 'vitest';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import { DataStructureType } from '../../Types/annotationType';
import { TYPES, typeNamed } from './__tests__/rolesProgram';

// The store's side of section 11 (docs/structs-compiler.md, "Which structs are
// drawn, and as what"): addTypeDeclaration adds the declaration and its default
// annotation in one update, before the first step arrives, whether or not the
// Configure panel is open. Removing a role is checked through the panel, in
// Configuration.types.test.tsx. TYPES is roles_program.c's, as recorded.

const initial = useGlobalStore.getState();
afterEach(() => useGlobalStore.setState(initial, true));

const roleIn = (typeName: string) => {
  const annotation = useGlobalStore.getState().visualizer.userAnnotation.typeAnnotation[typeName];
  if (annotation === undefined) return 'not drawn';
  return annotation.type === DataStructureType.BinaryTree
    ? `tree: value ${annotation.value.name}, left ${annotation.left.name}, right ${annotation.right.name}`
    : `list: value ${annotation.value.name}, next ${annotation.next.name}`;
};

describe('addTypeDeclaration', () => {
  it.each([
    ['struct node', 'tree: value height, left left, right right'],
    ['Node', 'not drawn'],
    ['struct list', 'list: value value, next next'],
    ['struct pair', 'list: value tag, next a'],
    ['struct point', 'not drawn'],
  ])('%s: adds the declaration and its default role in one update', (typeName, role) => {
    const updates: { declared: boolean; role: string }[] = [];
    const stop = useGlobalStore.subscribe((state) =>
      updates.push({
        declared: state.visualizer.typeDeclarations.some((type) => type.typeName === typeName),
        role: roleIn(typeName),
      })
    );
    useGlobalStore.getState().addTypeDeclaration(typeNamed(typeName));
    stop();
    expect(
      updates,
      `addTypeDeclaration(roles_program.c’s ${typeName}) with no panel open: the store’s updates, each with whether ${typeName} is declared and what it’s drawn as. One update, with both`
    ).toEqual([{ declared: true, role }]);
  });

  it('gives every struct of a program its default role, in the order declared', () => {
    TYPES.forEach((type) => useGlobalStore.getState().addTypeDeclaration(type));
    const { typeDeclarations, userAnnotation } = useGlobalStore.getState().visualizer;
    expect(
      typeDeclarations.map(({ typeName }) => typeName),
      'roles_program.c’s types added one by one: the declarations, in order'
    ).toEqual(TYPES.map(({ typeName }) => typeName));
    expect(
      Object.keys(userAnnotation.typeAnnotation).sort(),
      'roles_program.c’s types added one by one: the structs with a role (a typedef and a struct with no links have none)'
    ).toEqual(['struct list', 'struct node', 'struct pair']);
  });
});
