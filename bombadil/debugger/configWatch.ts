// What the Configure tab should show (2c.3), as a pure reducer over what the
// person did: the tab and sections shown, each type's role and fields (Linked
// List Node, Binary Tree Node, Not Visualized), and the stack roles chosen by
// variable name. Settings survive section toggles and tabs. Unit tested in Node.
import { canBeList, canBeTree, type FieldName, type TypeInfo } from './annotatePrograms.ts';

export type TypeSetting =
  | { status: 'notVisualized' }
  | { status: 'linkedList'; data: FieldName; next: FieldName }
  | { status: 'binaryTree'; data: FieldName; left: FieldName; right: FieldName }
  // Linked List Node or Binary Tree Node on a type that cannot be one: the error shows.
  | { status: 'impossible'; role: 'linkedList' | 'binaryTree' };

export type Role = 'linkedList' | 'binaryTree' | 'notVisualized';
export type Field = 'data' | 'next' | 'left' | 'right';

export type View = { tab: 'configure' | 'inspect'; typesOpen: boolean; stackOpen: boolean };

export type ConfigWatch =
  // No session, or no step yet.
  | { status: 'empty'; view: View }
  | {
      status: 'listed';
      view: View;
      types: readonly TypeInfo[];
      settings: Readonly<Record<string, TypeSetting>>;
      /** Only what the person chose, by variable name: whether labelled or off. */
      stack: Readonly<Record<string, 'labelled' | 'notVisualized'>>;
      /** The latest step's index. */
      latest: number;
    };

type Listed = Extract<ConfigWatch, { status: 'listed' }>;

export type ConfigEvent =
  | { type: 'compiled' }
  // The first one lists the types with their defaults; a later one only moves latest.
  | { type: 'stepArrived'; latest: number; types: readonly TypeInfo[] }
  | { type: 'typeRoleChosen'; name: string; role: Role }
  | { type: 'fieldChosen'; name: string; field: Field; choice: FieldName }
  // `row` as shown, such as `struct item * list`.
  | { type: 'stackRoleChosen'; row: string; role: Role }
  | { type: 'sectionToggled'; section: 'types' | 'stack' }
  | { type: 'tabSelected'; tab: View['tab'] };

/** No session, Configure selected, both sections open. */
export const FRESH_CONFIG: ConfigWatch = {
  status: 'empty',
  view: { tab: 'configure', typesOpen: true, stackOpen: true },
};

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${JSON.stringify(value)}`);
}

const listDefault = (type: TypeInfo): TypeSetting => ({
  status: 'linkedList',
  data: type.values[0],
  next: type.nexts[0],
});

const treeDefault = (type: TypeInfo): TypeSetting => ({
  status: 'binaryTree',
  data: type.tree!.values[0],
  left: type.tree!.links[0],
  right: type.tree!.links[1],
});

/** Default setting when compiled: Binary Tree if inferred, else Linked List if possible, else Not Visualized. */
export const defaultSetting = (type: TypeInfo): TypeSetting =>
  type.tree?.defaultTree && canBeTree(type)
    ? treeDefault(type)
    : canBeList(type)
      ? listDefault(type)
      : { status: 'notVisualized' };

const sameSetting = (a: TypeSetting, b: TypeSetting): boolean => {
  if (a.status !== b.status) return false;
  switch (a.status) {
    case 'notVisualized':
      return true;
    case 'linkedList':
      return b.status === 'linkedList' && a.data === b.data && a.next === b.next;
    case 'binaryTree':
      return b.status === 'binaryTree' && a.data === b.data && a.left === b.left && a.right === b.right;
    case 'impossible':
      return b.status === 'impossible' && a.role === b.role;
    default:
      return assertNever(a);
  }
};

const settingOf = (watch: Listed, name: string): TypeSetting | null =>
  Object.hasOwn(watch.settings, name) ? watch.settings[name] : null;

/** Whether a listed type's select field is not the first choice. */
export function isFieldChanged(watch: ConfigWatch, name: string, field: Field): boolean {
  if (watch.status !== 'listed') return false;
  const type = watch.types.find((t) => t.name === name);
  const setting = settingOf(watch, name);
  if (!type || !setting) return false;
  if (setting.status === 'linkedList') {
    if (field === 'data') return setting.data !== type.values[0];
    if (field === 'next') return setting.next !== type.nexts[0];
  }
  if (setting.status === 'binaryTree' && type.tree) {
    if (field === 'data') return setting.data !== type.tree.values[0];
    if (field === 'left') return setting.left !== type.tree.links[0];
    if (field === 'right') return setting.right !== type.tree.links[1];
  }
  return false;
}

/** True when no session is listed, or every type has its default settings. */
export const areTypesDefault = (watch: ConfigWatch): boolean => {
  switch (watch.status) {
    case 'empty':
      return true;
    case 'listed':
      return watch.types.every((type) => {
        const setting = settingOf(watch, type.name);
        return setting === null || sameSetting(setting, defaultSetting(type));
      });
    default:
      return assertNever(watch);
  }
};

/** A stack row's variable name (its last word) and its type. */
export const splitRow = (row: string): { name: string; type: string } => {
  const trimmed = row.trim();
  const at = trimmed.lastIndexOf(' ');
  return { name: trimmed.slice(at + 1), type: trimmed.slice(0, Math.max(at, 0)).trim() };
};

const POINTER_TO_STRUCT = /^(?:(?:const|volatile) )*(struct .+?) \*(?: ?(?:const|volatile|restrict))*$/;

/** The labelled role for a stack row (`binaryTree` or `linkedList`), matching client `pointerRole`. */
export function stackLabelRole(watch: ConfigWatch, row: string): 'linkedList' | 'binaryTree' {
  if (watch.status !== 'listed') return 'linkedList';
  const { type } = splitRow(row);
  const pointee = POINTER_TO_STRUCT.exec(type)?.[1];
  const setting = pointee ? settingOf(watch, pointee) : null;
  const active = (s: TypeSetting | null): s is Extract<TypeSetting, { status: 'linkedList' | 'binaryTree' }> =>
    s !== null && (s.status === 'linkedList' || s.status === 'binaryTree');
  const drawn = active(setting) ? [setting] : Object.values(watch.settings).filter(active);
  return drawn.length > 0 && drawn.every((s) => s.status === 'binaryTree') ? 'binaryTree' : 'linkedList';
}

/** The role a stack row shows: off when turned off, else `stackLabelRole` for pointers or opted-in variables. */
export const stackRoleOf = (watch: ConfigWatch, row: string): Role => {
  const { name, type } = splitRow(row);
  if (watch.status === 'listed' && Object.hasOwn(watch.stack, name)) {
    return watch.stack[name] === 'notVisualized' ? 'notVisualized' : stackLabelRole(watch, row);
  }
  return type.endsWith('*') ? stackLabelRole(watch, row) : 'notVisualized';
};

const withSetting = (watch: Listed, name: string, setting: TypeSetting): ConfigWatch => {
  const before = settingOf(watch, name);
  if (before !== null && sameSetting(before, setting)) return watch;
  return { ...watch, settings: { ...watch.settings, [name]: setting } };
};

function onStepArrived(state: ConfigWatch, event: Extract<ConfigEvent, { type: 'stepArrived' }>): ConfigWatch {
  switch (state.status) {
    case 'empty': {
      const settings: Record<string, TypeSetting> = {};
      for (const type of event.types) settings[type.name] = defaultSetting(type);
      return { status: 'listed', view: state.view, types: event.types, settings, stack: {}, latest: event.latest };
    }
    case 'listed':
      return state.latest === event.latest ? state : { ...state, latest: event.latest };
    default:
      return assertNever(state);
  }
}

function onTypeRole(state: Listed, event: Extract<ConfigEvent, { type: 'typeRoleChosen' }>): ConfigWatch {
  const type = state.types.find((t) => t.name === event.name);
  const setting = settingOf(state, event.name);
  if (!type || !setting) return state;
  switch (event.role) {
    case 'notVisualized':
      return withSetting(state, type.name, { status: 'notVisualized' });
    case 'linkedList':
      if (setting.status === 'linkedList' || (setting.status === 'impossible' && setting.role === 'linkedList')) return state;
      return withSetting(state, type.name, canBeList(type) ? listDefault(type) : { status: 'impossible', role: 'linkedList' });
    case 'binaryTree':
      if (setting.status === 'binaryTree' || (setting.status === 'impossible' && setting.role === 'binaryTree')) return state;
      return withSetting(state, type.name, canBeTree(type) ? treeDefault(type) : { status: 'impossible', role: 'binaryTree' });
    default:
      return assertNever(event.role);
  }
}

function onFieldChosen(state: Listed, event: Extract<ConfigEvent, { type: 'fieldChosen' }>): ConfigWatch {
  const type = state.types.find((t) => t.name === event.name);
  const setting = settingOf(state, event.name);
  if (!type || !setting) return state;
  if (setting.status === 'linkedList') {
    if (event.field === 'data') return type.values.includes(event.choice) ? withSetting(state, type.name, { ...setting, data: event.choice }) : state;
    if (event.field === 'next') return type.nexts.includes(event.choice) ? withSetting(state, type.name, { ...setting, next: event.choice }) : state;
    return state;
  }
  if (setting.status === 'binaryTree' && type.tree) {
    if (event.field === 'data') return type.tree.values.includes(event.choice) ? withSetting(state, type.name, { ...setting, data: event.choice }) : state;
    if (event.field === 'left' && type.tree.links.includes(event.choice)) {
      const right = setting.right === event.choice ? setting.left : setting.right;
      return withSetting(state, type.name, { ...setting, left: event.choice, right });
    }
    if (event.field === 'right' && type.tree.links.includes(event.choice)) {
      const left = setting.left === event.choice ? setting.right : setting.left;
      return withSetting(state, type.name, { ...setting, left, right: event.choice });
    }
  }
  return state;
}

function onStackRole(state: Listed, event: Extract<ConfigEvent, { type: 'stackRoleChosen' }>): ConfigWatch {
  const wanted = event.role === 'notVisualized' ? 'notVisualized' : 'labelled';
  const current = stackRoleOf(state, event.row) === 'notVisualized' ? 'notVisualized' : 'labelled';
  if (current === wanted) return state;
  const { name } = splitRow(event.row);
  return { ...state, stack: { ...state.stack, [name]: wanted } };
}

function onSectionToggled(state: ConfigWatch, section: 'types' | 'stack'): ConfigWatch {
  switch (section) {
    case 'types':
      return { ...state, view: { ...state.view, typesOpen: !state.view.typesOpen } };
    case 'stack':
      return { ...state, view: { ...state.view, stackOpen: !state.view.stackOpen } };
    default:
      return assertNever(section);
  }
}

const onListed = (state: ConfigWatch, change: (listed: Listed) => ConfigWatch): ConfigWatch =>
  state.status === 'listed' ? change(state) : state;

export function transition(state: ConfigWatch, event: ConfigEvent): ConfigWatch {
  switch (event.type) {
    case 'compiled':
      return state.status === 'empty' ? state : { status: 'empty', view: state.view };
    case 'stepArrived':
      return onStepArrived(state, event);
    case 'typeRoleChosen':
      return onListed(state, (listed) => onTypeRole(listed, event));
    case 'fieldChosen':
      return onListed(state, (listed) => onFieldChosen(listed, event));
    case 'stackRoleChosen':
      return onListed(state, (listed) => onStackRole(listed, event));
    case 'sectionToggled':
      return onSectionToggled(state, event.section);
    case 'tabSelected':
      return state.view.tab === event.tab ? state : { ...state, view: { ...state.view, tab: event.tab } };
    default:
      return assertNever(event);
  }
}
