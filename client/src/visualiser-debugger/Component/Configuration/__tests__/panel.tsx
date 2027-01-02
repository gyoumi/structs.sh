import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MotionGlobalConfig } from 'framer-motion';
import { afterAll, afterEach, beforeAll } from 'vitest';
import type { TypeDeclaration } from '@/Services/debugger/wasm/debugSection';
import { useFrontendStateStore } from '@/visualiser-debugger/Store/frontendStateStore';
import { useGlobalStore } from '@/visualiser-debugger/Store/globalStateStore';
import type { DataStructureAnnotation } from '@/visualiser-debugger/Types/annotationType';
import { DataStructureType } from '@/visualiser-debugger/Types/annotationType';
import type { ProgramState } from '@/visualiser-debugger/Types/programState';
import Configuration from '../Configuration';
import { STATE, TYPES } from './rolesProgram';

// Drives the Configure panel (Configuration.tsx) the way a user does, for the
// panel's tests. A row is one type or one stack variable: its name as the
// panel prints it (`struct node`, `Tree t`), its role button, and below it
// the role's own fields or error.

export const ROLE_TEXTS = ['Linked List Node', 'Binary Tree Node', 'Not Visualized'];

/** Run once per test file: animations off, pointer capture for Radix's select, stores reset. */
export const setUpPanelEnvironment = () => {
  const initial = useGlobalStore.getState();
  beforeAll(() => {
    MotionGlobalConfig.skipAnimations = true;
    Object.assign(Element.prototype, {
      hasPointerCapture: () => false,
      setPointerCapture: () => {},
      releasePointerCapture: () => {},
    });
  });
  afterEach(() => {
    useGlobalStore.setState(initial, true);
    useFrontendStateStore.getState().resetTimeline();
  });
  afterAll(() => {
    MotionGlobalConfig.skipAnimations = false;
  });
};

/** Shows the step at `index` of the timeline, as the slider does. */
export const showStep = (index: number) =>
  act(() => useFrontendStateStore.getState().jumpToState(index));

/** Tells the stores about `types` as the debugger does, then the steps `states`, and shows the last. */
export const loadProgram = (types: TypeDeclaration[] = TYPES, ...states: ProgramState[]) => {
  const steps = states.length === 0 ? [STATE] : states;
  const { addTypeDeclaration, setLatestProgramState } = useGlobalStore.getState();
  types.forEach((type) => addTypeDeclaration(type));
  steps.forEach((state) => {
    setLatestProgramState(state);
    const { userAnnotation } = useGlobalStore.getState().visualizer;
    useFrontendStateStore.getState().pushStep(state, userAnnotation);
  });
  showStep(steps.length - 1);
};

export const renderPanel = async () => {
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  render(<Configuration />);
  await act(async () => {});
  return user;
};

const textOf = (el: Element | null | undefined) =>
  (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

const isRoleButton = (el: Element) => el.tagName === 'BUTTON' && ROLE_TEXTS.includes(textOf(el));

/**
 * The row for `label`: the largest element around the printed name that holds no
 * other row's name.
 */
export const rowOf = (label: string): HTMLElement => {
  const names = [...document.querySelectorAll('pre')];
  const name = names.find((pre) => textOf(pre) === label);
  if (!name) {
    throw new Error(
      `the Configure panel prints no \`${label}\`; it prints: ${names.map((pre) => `\`${textOf(pre)}\``).join(', ')}`
    );
  }
  let row: HTMLElement = name;
  while (row.parentElement && row.parentElement.querySelectorAll('pre').length === 1) {
    row = row.parentElement;
  }
  return row;
};

const roleButtons = (row: HTMLElement) => [...row.querySelectorAll('button')].filter(isRoleButton);

/** The role the row's button reads. */
export const roleOf = (label: string) => {
  const [toggle] = roleButtons(rowOf(label));
  if (!toggle)
    throw new Error(`\`${label}\`'s row has no button reading one of ${ROLE_TEXTS.join(', ')}`);
  return textOf(toggle);
};

/** Opens the row's role menu and picks `role`. */
export const pickRole = async (
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  role: string
) => {
  const [toggle] = roleButtons(rowOf(label));
  if (!toggle) throw new Error(`\`${label}\`'s row has no role button`);
  await user.click(toggle);
  const option = roleButtons(rowOf(label))
    .filter((button) => button !== toggle && textOf(button) === role)
    .at(-1);
  if (!option) {
    throw new Error(
      `after opening \`${label}\`'s role menu, it offers: ${roleButtons(rowOf(label)).slice(1).map(textOf).join(', ')}; not ${role}`
    );
  }
  await user.click(option);
};

/** The select beside `field` ("Node Data", "Left Child", ...) in the row, or null. */
export const selectIn = (label: string, field: string): HTMLElement | null => {
  const row = rowOf(label);
  const caption = within(row).queryByText(field, { exact: true });
  if (!caption?.parentElement) return null;
  return within(caption.parentElement).queryByRole('combobox');
};

/** The fields the row offers a select for, by caption. */
export const fieldCaptions = (label: string) =>
  ['Node Data', 'Next Node', 'Left Child', 'Right Child'].filter(
    (field) => selectIn(label, field) !== null
  );

/** The field name the select beside `field` shows (the last word of `int height`). */
export const shownField = (label: string, field: string) => {
  const select = selectIn(label, field);
  if (!select)
    throw new Error(
      `\`${label}\`'s row has no select beside "${field}"; it has: ${fieldCaptions(label).join(', ') || 'none'}`
    );
  return textOf(select).split(' ').at(-1) ?? '';
};

/** What the select beside `field` offers (`int height`), in order, leaving it closed. */
export const offeredOptions = async (
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  field: string
) => {
  const select = selectIn(label, field);
  if (!select) throw new Error(`\`${label}\`'s row has no select beside "${field}"`);
  await user.click(select);
  const offered = screen.getAllByRole('option').map(textOf);
  await user.keyboard('{Escape}');
  return offered;
};

/** The field names the select beside `field` offers, in order, leaving it closed. */
export const offeredFields = async (
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  field: string
) => (await offeredOptions(user, label, field)).map((option) => option.split(' ').at(-1) ?? '');

/** Picks the field named `name` in the select beside `field`. */
export const pickField = async (
  user: ReturnType<typeof userEvent.setup>,
  label: string,
  field: string,
  name: string
) => {
  const select = selectIn(label, field);
  if (!select) throw new Error(`\`${label}\`'s row has no select beside "${field}"`);
  await user.click(select);
  const options = screen.getAllByRole('option');
  const option = options.find((each) => textOf(each).split(' ').at(-1) === name);
  if (!option) {
    throw new Error(
      `"${field}" in \`${label}\`'s row offers ${options.map(textOf).join(', ')}; not ${name}`
    );
  }
  await user.click(option);
};

/** What the store says `typeName` is drawn as, for messages and comparisons. */
export const storedRole = (typeName: string) => {
  const annotation: DataStructureAnnotation | undefined =
    useGlobalStore.getState().visualizer.userAnnotation.typeAnnotation[typeName];
  if (annotation === undefined) return 'not drawn';
  switch (annotation.type) {
    case DataStructureType.BinaryTree:
      return `tree: value ${annotation.value.name}, left ${annotation.left.name}, right ${annotation.right.name}`;
    case DataStructureType.LinkedList:
      return `list: value ${annotation.value.name}, next ${annotation.next.name}`;
    default:
      return JSON.stringify(annotation);
  }
};

/** The text of the row, for checking an error it shows. */
export const rowText = (label: string) => textOf(rowOf(label));
