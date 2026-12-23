// The numbers of today's crumb as the player swaps them (3a.2), as a pure
// reducer for swapExtractor.ts. The watch is away (off /crumbs), loading (its
// crumb not shown yet), free (nothing picked) or picked (one slot picked). A
// click on a free slot picks it, on the picked slot unpicks it, and on another
// free slot swaps the two values and says so; a click on a locked slot does
// nothing. swapChecks.ts compares the watch with the page. Unit tested in Node.
import { replyNamed, type ServedCrumb } from './crumbReplies.ts';

/** A crumb played by swapping numbers: every template but index drift. */
export type ArrayServedCrumb = Exclude<ServedCrumb, { template: 'linked-list-index-drift' }>;

export type SwapWatch =
  | { status: 'away' }
  /** On /crumbs, its crumb not shown yet. */
  | { status: 'loading' }
  // Nothing picked; `announced` is what the live line says.
  | { status: 'free'; reply: string; values: readonly number[]; announced: string }
  | { status: 'picked'; reply: string; values: readonly number[]; announced: string; slot: number };

export type SwapEvent =
  | { type: 'left' }
  /** The page mounted: a load, a link, Back or Forward. */
  | { type: 'arrived' }
  /** The crumb of this reply is shown for the first time since `arrived`. */
  | { type: 'shown'; reply: string }
  /** The slot holding `value` was clicked. */
  | { type: 'clicked'; value: number };

export const AWAY: SwapWatch = { status: 'away' };
const LOADING: SwapWatch = { status: 'loading' };

/** The array crumb a reply name serves (`slow-` names count as their plain ones); throws for any other name. */
export function arrayCrumbOf(reply: string): ArrayServedCrumb {
  const found = replyNamed(reply);
  if (found === null || found.view.kind !== 'crumb' || found.view.crumb.template === 'linked-list-index-drift') {
    throw new Error(`The reply "${reply}" serves no array crumb: the spec and the fixture API no longer agree`);
  }
  return found.view.crumb;
}

/** The slots of a reply's crumb that are locked. */
export function lockedSlots(reply: string): readonly number[] {
  const crumb = arrayCrumbOf(reply);
  return 'fixed' in crumb ? crumb.fixed : [];
}

/** The values with slots `a` and `b` swapped, as a new list. */
const swapped = (values: readonly number[], a: number, b: number): number[] =>
  values.map((value, i) => (i === a ? values[b] : i === b ? values[a] : value));

type Playing = Extract<SwapWatch, { status: 'free' | 'picked' }>;

/** What a click on the slot holding `value` does to a crumb being played. */
function click(state: Playing, value: number): SwapWatch {
  const slot = state.values.indexOf(value);
  if (slot < 0) throw new Error(`No slot holds ${value} in ${JSON.stringify(state.values)}: the page and the spec no longer agree`);
  if (lockedSlots(state.reply).includes(slot)) return state;
  const { reply, values, announced } = state;
  switch (state.status) {
    case 'free':
      return { status: 'picked', reply, values, announced, slot };
    case 'picked':
      if (state.slot === slot) return { status: 'free', reply, values, announced };
      return { status: 'free', reply, values: swapped(values, state.slot, slot), announced: `Swapped ${values[state.slot]} and ${value}` };
    default:
      return state satisfies never;
  }
}

export function swapTransition(state: SwapWatch, event: SwapEvent): SwapWatch {
  switch (event.type) {
    case 'left':
      return state.status === 'away' ? state : AWAY;
    case 'arrived':
      return state.status === 'loading' ? state : LOADING;
    case 'shown':
      return state.status === 'loading' ? { status: 'free', reply: event.reply, values: arrayCrumbOf(event.reply).values, announced: '' } : state;
    case 'clicked':
      return state.status === 'free' || state.status === 'picked' ? click(state, event.value) : state;
    default:
      return event satisfies never;
  }
}
