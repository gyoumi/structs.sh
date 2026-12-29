// Compares the Configure tab shown with the model (configWatch.ts): the tab,
// which sections show content, the type rows and their roles, selects and
// errors, and each stack row's role and error. Pure, unit tested in Node.
import { splitRow, stackRoleOf, type ConfigWatch, type Field, type TypeSetting } from './configWatch.ts';

export type ShownRow = { text: string; role: string; selects: readonly string[]; error: string | null };

/** A section is null when its content is not on the page. */
export type ShownConfig = { tab: string | null; types: readonly ShownRow[] | null; stack: readonly ShownRow[] | null };

export const ROLE_NAMES = {
  linkedList: 'Linked List Node',
  binaryTree: 'Binary Tree Node',
  notVisualized: 'Not Visualized',
} as const;

export const TYPE_ERRORS = {
  linkedList: 'Error: No possible linked list annotation can be made.',
  binaryTree: 'Error: No possible binary tree annotation can be made.',
} as const;

export const STACK_ERRORS = {
  linkedList: 'Error: Local Variable is not a pointer linked list annotation can be made.',
  binaryTree: 'Error: Local Variable is not a pointer binary tree annotation can be made.',
} as const;

type Row = { role: string; selects: readonly string[]; error: string | null };

const show = (value: unknown): string => JSON.stringify(value);

function typeRowOf(setting: TypeSetting): Row {
  switch (setting.status) {
    case 'notVisualized':
      return { role: ROLE_NAMES.notVisualized, selects: [], error: null };
    case 'linkedList':
      return { role: ROLE_NAMES.linkedList, selects: [setting.data, setting.next], error: null };
    case 'binaryTree':
      return { role: ROLE_NAMES.binaryTree, selects: [setting.data, setting.left, setting.right], error: null };
    case 'impossible':
      return { role: ROLE_NAMES[setting.role], selects: [], error: TYPE_ERRORS[setting.role] };
    default:
      return setting satisfies never;
  }
}

function stackRowOf(watch: ConfigWatch, text: string): Row {
  const role = stackRoleOf(watch, text);
  const pointer = splitRow(text).type.endsWith('*');
  return {
    role: ROLE_NAMES[role],
    selects: [],
    error: role !== 'notVisualized' && !pointer ? STACK_ERRORS[role] : null,
  };
}

function rowDifference(where: string, expected: Row, shown: ShownRow, withSelects: boolean): string | null {
  const pick = ({ role, error, selects }: Row) => (withSelects ? { role, error, selects } : { role, error });
  const want = show(pick(expected));
  const got = show(pick(shown));
  return want === got ? null : `${where}: expected ${want}, shown ${got}`;
}

function typesDifference(watch: ConfigWatch, rows: readonly ShownRow[]): string | null {
  const types = watch.status === 'listed' ? watch.types : [];
  const names = types.map((t) => t.name);
  const shownNames = rows.map((r) => r.text);
  if (show(shownNames) !== show(names)) return `Types: expected rows ${show(names)}, shown ${show(shownNames)}`;
  if (watch.status !== 'listed') return null;
  for (const [i, type] of types.entries()) {
    const setting = Object.hasOwn(watch.settings, type.name) ? watch.settings[type.name] : null;
    const problem = setting && rowDifference(`Types ${show(type.name)}`, typeRowOf(setting), rows[i], true);
    if (problem) return problem;
  }
  return null;
}

function stackDifference(watch: ConfigWatch, rows: readonly ShownRow[]): string | null {
  if (watch.status === 'empty' && rows.length > 0) return `Stack Variable: expected no rows before the first step, shown ${show(rows.map((r) => r.text))}`;
  for (const row of rows) {
    const problem = rowDifference(`Stack Variable ${show(row.text)}`, stackRowOf(watch, row.text), row, false);
    if (problem) return problem;
  }
  return null;
}

function sectionDifference(
  name: string,
  expectedOpen: boolean,
  rows: readonly ShownRow[] | null,
  compare: (rows: readonly ShownRow[]) => string | null,
): string | null {
  if (!expectedOpen) return rows === null ? null : `${name}: expected closed, its content is shown`;
  return rows === null ? `${name}: expected open, no content shown` : compare(rows);
}

/** The first role button or tab that differs from the model, or null. */
export function rolesDifference(watch: ConfigWatch, shown: ShownConfig): string | null {
  if (shown.tab !== watch.view.tab) return `expected tab ${show(watch.view.tab)}, shown ${show(shown.tab)}`;
  if (watch.status !== 'listed') return null;
  for (const row of shown.types ?? []) {
    const setting = Object.hasOwn(watch.settings, row.text) ? watch.settings[row.text] : null;
    const role = setting && typeRowOf(setting).role;
    if (role && row.role !== role) return `Types ${show(row.text)}: expected role ${show(role)}, shown ${show(row.role)}`;
  }
  for (const row of shown.stack ?? []) {
    const role = ROLE_NAMES[stackRoleOf(watch, row.text)];
    if (row.role !== role) return `Stack Variable ${show(row.text)}: expected role ${show(role)}, shown ${show(row.role)}`;
  }
  return null;
}

/** The open select: its type row, field and the options it offers. */
export type OpenSelect = { row: string; field: Field; options: readonly string[] };

/** How the options of the open select differ from the type's fields, in order, or null. */
export function optionsDifference(watch: ConfigWatch, select: OpenSelect | null): string | null {
  if (select === null) return null;
  const type = watch.status === 'listed' ? watch.types.find((t) => t.name === select.row) : undefined;
  const setting = watch.status === 'listed' && Object.hasOwn(watch.settings, select.row) ? watch.settings[select.row] : null;
  let offered: readonly string[] = [];
  if (type && setting?.status === 'binaryTree' && type.tree) {
    offered = select.field === 'data' ? type.tree.values : select.field === 'left' || select.field === 'right' ? type.tree.links : [];
  } else if (type) {
    offered = select.field === 'data' ? type.values : select.field === 'next' ? type.nexts : [];
  }
  if (show(select.options) === show(offered)) return null;
  return `${show(select.row)} ${select.field}: expected options ${show(offered)}, shown ${show(select.options)}`;
}

/** The first difference between the panel and the model, or null. */
export function configDifference(watch: ConfigWatch, shown: ShownConfig): string | null {
  const { view } = watch;
  if (shown.tab !== view.tab) return `expected tab ${show(view.tab)}, shown ${show(shown.tab)}`;
  const inConfigure = view.tab === 'configure';
  return (
    sectionDifference('Types', inConfigure && view.typesOpen, shown.types, (rows) => typesDifference(watch, rows)) ??
    sectionDifference('Stack Variable', inConfigure && view.stackOpen, shown.stack, (rows) => stackDifference(watch, rows))
  );
}
