import { clickTarget, type ClickTarget } from '../visualiser/clickTarget.ts';
import { timelineButtonFraction } from './sliderJumps.ts';

/** Hit-test the same point the runner will use, clear of the sliding label (B65). */
export function timelineButtonTargets(doc: Document, win: Window, button: Element | null): ClickTarget[] {
  if (!button) return [];
  const slider = button.parentElement?.querySelector('.MuiSlider-root');
  const fraction = timelineButtonFraction(button.getBoundingClientRect(), slider?.getBoundingClientRect() ?? null);
  const target = clickTarget(doc, win, button, false, fraction);
  return target ? [target] : [];
}
