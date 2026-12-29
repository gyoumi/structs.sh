import { describe, expect, it } from 'vitest';
import { treeNodeFontSize } from '@/visualiser-src/common/GenericGraphicalTreeNode';
import { listNodeFontSize } from '@/visualiser-src/linked-list-visualiser/util/util';
import { fitLabel } from './fitLabel';

// What a node's circle says for its label. The user saw 999999 as 9999 in the light theme: its ends
// were outside the circle, white on white. How wide a text really is depends on the browser's font,
// so the e2e test in linked-list.spec.ts measures that. These tests cover what is written.

/** The estimate the text is fitted by, in ems: a wide character is 1.1, any other 0.7. */
const emsOf = (text: string) =>
  [...text].reduce((ems, char) => ems + (/[A-Zmw%@&#…]/.test(char) ? 1.1 : 0.7), 0);
/** The circle is 50 across, and a text may take this much of it. */
const MOST_ACROSS = 46;
/** The font size under which a whole label is shown on hover too. */
const READABLE = 20;

const LONG_TEXTS = ['"hello, world, it is me"', '1,2,3,4,5,6,7,8,9,10', '"WWWWWWWWWW"'];
const LABELS = [
  ...['0', '7', '-5', '42', '??', '999', '-99', "'a'", "'W'", "'\\n'", '{…}'],
  ...['1000', '-1000', '999999', '5123456', '65716', '2147483647', '-2147483648', '0x102a0'],
  ...['0x7ffeefbff5c8', '3.14', '3.14159265358979', '0.9999999999', '1.7976931348623157e+308'],
  ...LONG_TEXTS,
];

const textOf = (label: string) => fitLabel(label, listNodeFontSize).text;

describe.each([
  ['listNodeFontSize', listNodeFontSize],
  ['treeNodeFontSize', treeNodeFontSize],
])('fitLabel with %s', (_, pageFontSize) => {
  const fit = (label: string) => fitLabel(label, pageFontSize);

  it.each(['7', '-5', '??', '999', '-99'])(
    'leaves the short text %s as the pages write it',
    (label) => {
      expect(
        fit(label),
        `${label}: whole, in the pages' own size, with nothing to show on hover`
      ).toEqual({
        text: label,
        fontSize: Number(pageFontSize(label)),
        onHover: null,
      });
    }
  );

  it.each(LABELS)(
    'writes %s no wider than its circle, and no larger than the pages do',
    (label) => {
      const { text, fontSize } = fit(label);
      expect(
        fontSize * emsOf(text),
        `${label}, written as ${text} at ${fontSize}: its width by the estimate`
      ).toBeLessThanOrEqual(MOST_ACROSS + 1e-6);
      expect(
        fontSize,
        `${label}, written as ${text}: the size, against the pages' own`
      ).toBeCloseTo(Math.min(Number(pageFontSize(text)), MOST_ACROSS / emsOf(text)), 6);
    }
  );

  it('never writes a longer number in larger text', () => {
    const sizes = ['1', '12', '123', '1234', '12345', '123456', '1234567', '2147483647'].map(
      (label) => fit(label).fontSize
    );
    expect(sizes, 'font sizes for 1 to 7 and 10 digits').toEqual([...sizes].sort((a, b) => b - a));
  });

  it('writes no shortened text smaller than the longest int', () => {
    const smallest = fit('-2147483648').fontSize;
    ['"WWWWWWWWWWWWW"', '0.10000000149011612', '1,2,3,4,5,6,7,8,9,10,11,12'].forEach((label) => {
      expect(fit(label).fontSize, `font size for ${label}, against -2147483648's`).toBeGreaterThan(
        smallest
      );
    });
  });

  it('gives the whole label for hovering when it’s shortened or hard to read, and only then', () => {
    LABELS.forEach((label) => {
      const { text, fontSize, onHover } = fit(label);
      expect(onHover, `${label}, written as ${text} at ${fontSize}: what hovering it shows`).toBe(
        text !== label || fontSize < READABLE ? label : null
      );
    });
  });

  it.each([
    ['1000', 'four digits are small'],
    ['-2147483648', 'a long int is small'],
    ['0.3333333333333333', 'rounded'],
    ['0.9999999999', 'written as 1, in text of the usual size'],
    ['"hello, world, it is me"', 'cut'],
  ])('shows %s in full on hover: %s', (label) => {
    expect(fit(label).onHover, `what hovering ${label} shows`).toBe(label);
  });
});

describe('fitLabel’s text', () => {
  it('caps the size a page asks for, at 46 across', () => {
    const size = (label: string) => fitLabel(label, () => '38').fontSize;
    expect(size('7'), '7 asked for at 38: 0.7em is 26.6 across, so it stays 38').toBe(38);
    expect(size('123456'), '123456 asked for at 38: 6 digits of 0.7em in 46').toBeCloseTo(46 / 4.2);
    expect(size('WW'), 'WW asked for at 38: 2 letters of 1.1em in 46').toBeCloseTo(46 / 2.2);
  });

  it.each([
    ...['1000', '-1000', '999999', '65716', '2147483647', '-2147483648', '9999999999'],
    ...['0x102a0', '0x7ffeefbff5c8'],
  ])('writes the int or address %s in full', (label) => {
    expect(textOf(label), `text for ${label}`).toBe(label);
  });

  it.each([
    ['pi', '3.14159265358979', '3.141593'],
    ['1.0 / 3', '0.3333333333333333', '0.333333'],
    ['a float set to 3.14', '3.140000104904175', '3.14'],
    ['a float set to 0.1', '0.10000000149011612', '0.1'],
    ['a negative one', '-0.3333333333333333', '-0.33333'],
    ['a large double keeps its exponent', '1.2345678901234567e+100', '1.2e+100'],
    ['a tiny one too', '-1.2345678901234567e-7', '-1.23e-7'],
    ['a whole one longer than any int', '123456789012345', '1.23e+14'],
    ['the largest double, not Infinity', '1.7976931348623157e+308', '1.8e+308'],
    ['the lowest double', '-1.7976931348623157e+308', '-2e+308'],
  ])('rounds a long decimal to about 8 characters: %s', (_, label, text) => {
    expect(textOf(label), `text for ${label}`).toBe(text);
  });

  it.each(LONG_TEXTS)('cuts the long text %s, and ends it in an ellipsis', (label) => {
    const text = textOf(label);
    expect(text, `text for ${label}: the start of it, then an ellipsis`).toMatch(/^.{4,}…$/);
    expect(label.startsWith(text.slice(0, -1)), `text for ${label}: ${text} starts like it`).toBe(
      true
    );
  });

  it('fits fewer wide characters than narrow ones', () => {
    const [wide, narrow] = ['"WWWWWWWWWW"', '"iiiiiiiiii"'].map((label) => textOf(label).length);
    expect(wide, `characters left of ten Ws, against ${narrow} of ten is`).toBeLessThan(narrow);
  });

  it('is quick for a very long text, such as that of a struct cell[30][30]', () => {
    const label = Array(30 * 30)
      .fill('[object Object]')
      .join(',');
    const start = performance.now();
    expect(textOf(label), 'text for 900 objects').toBe('[objec…');
    expect(performance.now() - start, 'ms to shorten 900 objects').toBeLessThan(500);
  }, 20_000);
});
