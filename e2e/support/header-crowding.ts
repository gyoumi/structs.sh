import type { Locator } from '@playwright/test';

/**
 * The page header's visible controls and how they fit: the brand link, the "Data structures" nav's links and its
 * More button, each radio of the picker, Debugger, Crumbs, the shortcuts button and the theme toggle.
 */
export interface HeaderCrowding {
  /** Each control as `"label" [left,top → right,bottom]`, in page order, for failure messages. */
  controls: string[];
  /** One line per pair of controls whose boxes overlap. */
  overlaps: string[];
  /** One line per control cut off by the viewport's sides or by a header element that clips its content. */
  clipped: string[];
  /** The header's scrollWidth less its clientWidth: more than 0 when its content is wider than it is. */
  headerOverflowPx: number;
}

export const readHeaderCrowding = (header: Locator): Promise<HeaderCrowding> =>
  header.evaluate((header): HeaderCrowding => {
    const round = (n: number) => Math.round(n * 10) / 10;
    const label = (el: Element) => (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    const hiddenUp = (el: Element) => {
      for (let node: Element | null = el; node && node !== header; node = node.parentElement) {
        if (node.getAttribute('aria-hidden') === 'true') return true;
      }
      return false;
    };
    const candidates = Array.from(header.querySelectorAll('a[href], button, [role="radio"]')).filter(
      (el) => el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !hiddenUp(el),
    );
    const controls = candidates
      .filter((el) => !candidates.some((other) => other !== el && other.contains(el)))
      .map((el) => ({ el, name: label(el), box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && box.height > 0);
    const at = (box: DOMRect) => `[${round(box.left)},${round(box.top)} → ${round(box.right)},${round(box.bottom)}]`;
    const overlaps: string[] = [];
    controls.forEach((a, i) =>
      controls.slice(i + 1).forEach((b) => {
        const width = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const height = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (width > 0.5 && height > 0.5) {
          overlaps.push(`"${a.name}" ${at(a.box)} overlaps "${b.name}" ${at(b.box)} by ${round(width)}x${round(height)}px`);
        }
      }),
    );
    const viewportWidth = window.innerWidth;
    const clipped = controls.flatMap(({ el, name, box }) => {
      if (box.left < -0.5 || box.right > viewportWidth + 0.5) return [`"${name}" ${at(box)} is outside the ${viewportWidth}px viewport`];
      for (let up = el.parentElement; up && up !== header.parentElement; up = up.parentElement) {
        const style = getComputedStyle(up);
        if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
        const clip = up.getBoundingClientRect();
        if (box.left < clip.left - 0.5 || box.right > clip.right + 0.5 || box.top < clip.top - 0.5 || box.bottom > clip.bottom + 0.5) {
          const tag = `${up.tagName.toLowerCase()}${up.classList[0] ? `.${up.classList[0]}` : ''}`;
          return [`"${name}" ${at(box)} is clipped by ${tag} ${at(clip)} (overflow ${style.overflowX}/${style.overflowY})`];
        }
      }
      return [];
    });
    return {
      controls: controls.map(({ name, box }) => `"${name}" ${at(box)}`),
      overlaps,
      clipped,
      headerOverflowPx: header.scrollWidth - header.clientWidth,
    };
  });
