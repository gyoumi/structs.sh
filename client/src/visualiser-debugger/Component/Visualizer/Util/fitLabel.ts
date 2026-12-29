import type { Circle, Text } from '@svgdotjs/svg.js';

/** How much of a node's circle, 50 across, its label may take. */
const LABEL_WIDTH = 46;
/** Smaller than this, about the size of four digits, a label is hard to read. */
const READABLE_SIZE = 20;

/** Widths in ems of the bold text, as wide as in the widest of the fonts browsers fall back on. */
const DIGIT = 0.7;
const WIDE = 1.1;
const widthOf = (text: string): number =>
  [...text].reduce((width, char) => width + (/[A-Zmw%@&#…]/.test(char) ? WIDE : DIGIT), 0);

/** Other text than an int or an address is shortened to this, as smaller text is hard to read. */
const MOST = 8 * DIGIT + 1e-9;
const fits = (text: string): boolean => widthOf(text) <= MOST;

/** A decimal rounded to as many digits as fit, with an exponent if need be; undefined for any other text. */
const roundToFit = (label: string): string | undefined => {
  const value = Number(label);
  if (!Number.isFinite(value)) return undefined;
  for (let digits = 17; digits > 0; digits -= 1) {
    const plain = String(Number(value.toPrecision(digits)));
    // Not made from the rounded number, as the largest doubles round up to Infinity, which doesn't fit.
    const withExponent = value.toExponential(digits - 1).replace(/\.?0+e/, 'e');
    const text = [plain, withExponent].find(fits);
    if (text !== undefined) return text;
  }
  return undefined;
};

/** The start of a text too long to fit. Looks at no more than could fit, as an array's text can be huge. */
const cutToFit = (text: string): string => {
  const chars = [...text.slice(0, 16)];
  while (chars.length > 0 && !fits(`${chars.join('')}…`)) chars.pop();
  return `${chars.join('')}…`;
};

const shorten = (label: string): string => {
  if (fits(label) || /^(-?\d{1,10}|0x[0-9a-f]+)$/.test(label)) return label;
  return roundToFit(label) ?? cutToFit(label);
};

/**
 * What to write in a node's circle for its label, and how large, so that none
 * of it is outside the circle. An int or an address is written in full; a
 * longer decimal is rounded, and any other longer text ends in an ellipsis.
 * `pageFontSize` is the size the visualiser pages write a text in. `onHover` is
 * the whole label, for text that is shortened or hard to read.
 */
export const fitLabel = (
  label: string,
  pageFontSize: (text: string) => string
): { text: string; fontSize: number; onHover: string | null } => {
  const text = shorten(label);
  const fontSize = Math.min(Number(pageFontSize(text)), LABEL_WIDTH / widthOf(text));
  return { text, fontSize, onHover: fontSize < READABLE_SIZE || text !== label ? label : null };
};

/** Writes a node's label in its circle, centred, and what hovering the node shows. */
export const writeNodeLabel = (
  { circle, text, x, y }: { circle: Circle; text: Text; x: number; y: number },
  label: string,
  pageFontSize: (text: string) => string
): void => {
  const fitted = fitLabel(label, pageFontSize);
  text.text(fitted.text).attr('font-size', fitted.fontSize);
  // Hovering the label counts as hovering the circle, which holds the title.
  text.attr('pointer-events', 'none').cx(x).cy(y);
  circle.find('title').forEach((title) => title.remove());
  if (fitted.onHover !== null) circle.element('title').words(fitted.onHover);
};
