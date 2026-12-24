// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { fireEvent } from '@testing-library/dom';
import { beforeEach, describe, expect, it } from 'vitest';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import { useGlobalStore } from '../../Store/globalStateStore';
import Configuration from './Configuration';

const LIST: TypeDeclaration = {
  typeName: 'struct list',
  fields: [
    { name: 'value', typeName: 'int' },
    { name: 'next', typeName: 'struct list *' },
  ],
};

/** The row's own button comes before its menu's. */
const shownRole = () => screen.getAllByRole('button', { name: /Node$/ })[0].textContent;

describe('a role the struct can’t have', () => {
  beforeEach(() => {
    const store = useGlobalStore.getState();
    store.clearTypeDeclarations();
    store.clearUserAnnotation();
    store.addTypeDeclaration(LIST);
  });

  it('gives way to the role the store has', () => {
    render(<Configuration />);
    const { typeAnnotation } = useGlobalStore.getState().visualizer.userAnnotation;
    fireEvent.click(screen.getByRole('button', { name: 'Linked List Node' }));
    fireEvent.click(screen.getByRole('button', { name: 'Binary Tree Node' }));
    expect(shownRole(), 'struct list’s role after picking it').toBe('Binary Tree Node');
    expect(
      screen.queryByText(/No possible/),
      'struct list (one link) picked as Binary Tree Node: the error is shown'
    ).not.toBeNull();

    act(() => useGlobalStore.getState().updateTypeAnnotation(typeAnnotation['struct list']));

    expect(
      shownRole(),
      'struct list drawn as a list again in the store, after an impossible role: the row’s role'
    ).toBe('Linked List Node');
  });
});
