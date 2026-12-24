// The custom actions of the crumbs specs. chooseReply (3a.1, 3a.2) chooses
// the reply the fixture API gives the next request to /api/crumbs, by its
// cookie, and changes nothing else; the specs learn the reply a request
// really got from the server. startOver (3a.3) does that and also forgets the
// tries saved in this browser, so the next load is a fresh game.
// dropSelection (3a.6) clears the text a drag across the page selected.
import { registerCustomAction } from '@antithesishq/bombadil/browser';
import { REPLY_COOKIE } from './crumbReplies.ts';

export const CHOOSE_REPLY = 'chooseReply';
export const START_OVER = 'startOver';
export const DROP_SELECTION = 'dropSelection';
/** Where the client saves each dated crumb's tries. */
export const HISTORY_KEY = 'crumbs.history';

/** Sets the reply cookie (path=/) to `name`, a name from crumbReplies.ts, `slow-` ones included. */
export const chooseReply = registerCustomAction(CHOOSE_REPLY, async (doc: Document, _win: Window, name: string) => {
  doc.cookie = `${REPLY_COOKIE}=${name}; path=/; SameSite=Lax`;
});

/** Sets the reply cookie to `name` and removes the saved tries, so the next load of a crumb is a fresh game. */
export const startOver = registerCustomAction(START_OVER, async (doc: Document, win: Window, name: string) => {
  doc.cookie = `${REPLY_COOKIE}=${name}; path=/; SameSite=Lax`;
  win.localStorage.removeItem(HISTORY_KEY);
});

/** Clears the page's text selection: on Linux a press on selected text starts a native drag, and the page gets no pointer events until it ends. */
export const dropSelection = registerCustomAction(DROP_SELECTION, async (_doc: Document, win: Window) => {
  win.getSelection()?.removeAllRanges();
});
