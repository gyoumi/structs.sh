// Names the file manager spec (2c.1) types into the create dialog, and the
// names it never creates. Pure.

/**
 * Typed one or two at a time: plain names, names the seeded tree uses in
 * other folders, prototype names and `root` (B17 fixed in #262), spaces inside
 * and around, unicode, dots, upper case, markup, blanks (Create must stay
 * disabled) and pieces that extend another name.
 */
export const NAME_PIECES: readonly string[] = [
  'notes.c',
  'main.c',
  'util',
  'Data',
  'hello.c',
  'counter.c',
  'work',
  'lists',
  'empty',
  'root',
  'constructor',
  'toString',
  'my file.c',
  ' pad.c',
  'pad.c ',
  ' ',
  '   ',
  'héllo.c',
  '日本.c',
  '🙂.c',
  '.hidden',
  'a.b.c',
  '..',
  'README',
  'Main.C',
  '<b>x',
  '2',
  '.c',
  ' copy',
];

/** Longest name typed. */
export const MAX_NAME_LENGTH = 24;

/**
 * Names refused with an alert that leaves the create dialog open ('/' and
 * '__proto__') or reordered first by JavaScript object keys (digits only,
 * which the model does not follow).
 */
export function isForbiddenName(name: string): boolean {
  return name.includes('/') || name === '__proto__' || /^\d+$/.test(name);
}

/** Regexp source matching exactly this text, for TypeText. */
export const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
