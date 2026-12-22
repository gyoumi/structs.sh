// Where Bombadil should click an element, shared by the shell, nav and phone
// actions so none of them import each other just for this.
import { getFingerprint, type Fingerprint } from '@antithesishq/bombadil/browser';
import { isDisabledControl } from './extractors.ts';

export type ClickTarget = { fingerprint: Fingerprint; point: { x: number; y: number } };

/** Where to click an element: its centre, if that is on screen and not covered. */
export function clickTarget(doc: Document, win: Window, element: Element): ClickTarget | null {
  if (isDisabledControl(element)) return null;
  const style = win.getComputedStyle(element);
  if (style.display === 'none' || style.visibility === 'hidden') return null;
  if (parseFloat(style.opacity || '1') <= 0) return null;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  if (x < 0 || y < 0 || x >= win.innerWidth || y >= win.innerHeight) return null;
  const hit = doc.elementFromPoint(x, y);
  if (!hit || (hit !== element && !element.contains(hit))) return null;
  return { fingerprint: getFingerprint(element), point: { x, y } };
}
