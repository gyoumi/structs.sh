// The custom action of the loading (3a.1) and swapping (3a.2) specs: choose
// the reply the fixture API gives the next request to /api/crumbs, by its
// cookie. It changes nothing else; the specs learn the reply a request really
// got from the server.
import { registerCustomAction } from '@antithesishq/bombadil/browser';
import { REPLY_COOKIE } from './crumbReplies.ts';

export const CHOOSE_REPLY = 'chooseReply';

/** Sets the reply cookie (path=/) to `name`, a name from crumbReplies.ts, `slow-` ones included. */
export const chooseReply = registerCustomAction(CHOOSE_REPLY, async (doc: Document, _win: Window, name: string) => {
  doc.cookie = `${REPLY_COOKIE}=${name}; path=/; SameSite=Lax`;
});
