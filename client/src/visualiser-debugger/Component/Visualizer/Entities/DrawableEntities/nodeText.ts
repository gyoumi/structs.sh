/** The font size of a value short enough for it, up to three digits. */
const FULL_SIZE = 38;
/** How much of the circle's width the text may take. */
const FILL = 0.92;

/** Widths in ems of the bold text, as wide as in the widest of the fonts browsers fall back on. */
const DIGIT = 0.7;
const WIDE = 1.1;
const widthOf = (text: string): number =>
  [...text].reduce((width, char) => width + (/[A-Zmw%@&#…]/.test(char) ? WIDE : DIGIT), 0);

/** Other text than an int or an address is shortened to this, as smaller text is hard to read. */
const MOST = 8 * DIGIT + 1e-9;
const fits = (text: string): boolean => widthOf(text) <= MOST;

/** A decimal rounded to as many digits as fit, with an exponent if need be; undefined for any other text. */
function roundToFit(label: string): string | undefined {
  const value = Number(label);
  if (!Number.isFinite(value)) return undefined;
  for (let digits = 17; digits > 0; digits -= 1) {
    const rounded = Number(value.toPrecision(digits));
    const text = [String(rounded), rounded.toExponential()].find(fits);
    if (text !== undefined) return text;
  }
  return undefined;
}

function cutToFit(text: string): string {
  let length = text.length - 1;
  while (length > 0 && !fits(`${text.slice(0, length)}…`)) length -= 1;
  return `${text.slice(0, length)}…`;
}

function shorten(label: string): string {
  if (fits(label) || /^(-?\d{1,10}|0x[0-9a-f]+)$/.test(label)) return label;
  return roundToFit(label) ?? cutToFit(label);
}

/**
 * What to write in a node's circle for its value, and how large, so that none
 * of it is outside the circle. An int or an address is written in full; a
 * longer decimal is rounded, and any other longer text ends in an ellipsis.
 * `onHover` is the full value, for text that is shortened or smaller than usual.
 */
export function fitNodeText(
  label: string,
  radius: number
): { text: string; fontSize: number; onHover: string | null } {
  const text = shorten(label);
  const fontSize = Math.min(FULL_SIZE, (2 * radius * FILL) / widthOf(text));
  return { text, fontSize, onHover: fontSize < FULL_SIZE ? label : null };
}
