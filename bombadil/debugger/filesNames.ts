// Names the file manager spec (2c.1) types into the create dialog, and the
// names it never creates (B17). Pure.
import { parentOf, type Path } from './filesWatch.ts';

/**
 * Typed one or two at a time: plain names, names the seeded tree uses in
 * other folders, spaces inside and around, unicode, dots, upper case, markup,
 * blanks (Create must stay disabled) and pieces that extend another name.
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
 * B17: a name with '/', `root` in the root folder and names every object has
 * (`constructor`, `__proto__`...) break the tree. Names of digits only are
 * stored before the others (JS orders such keys first), so none is created.
 */
export function isForbiddenName(name: string, folder: Path): boolean {
  return name.includes('/') || (name === 'root' && folder === 'root') || name in Object.prototype || /^\d+$/.test(name);
}

/** B14: the path of a deleted file that is still selected may not be created again before another file is opened. */
export const isDeletedPath = (deletedFile: Path | null, folder: Path, name: string): boolean =>
  deletedFile !== null && parentOf(deletedFile) === folder && deletedFile === `${folder}/${name}`;

/** Regexp source matching exactly this text, for TypeText. */
export const literal = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
