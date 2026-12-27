import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { it } from 'node:test';
import { readRows } from './filesPage.ts';

const clientRequire = createRequire(new URL('../../client/package.json', import.meta.url));
const { JSDOM } = clientRequire('jsdom');

it('reads folder paragraphs and file button labels in order, ignoring icon ripple spans', (t) => {
  const { window } = new JSDOM(`
    <div class="Onboarding-rootContent">
      <div>
        <div>
          <button aria-label="root" aria-expanded="true">
            <svg data-testid="ExpandMoreIcon"></svg><span class="MuiTouchRipple-root"></span>
          </button>
          <p>root</p>
        </div>
        <div>
          <button type="button" style="margin-left:22px">
            <svg data-testid="InsertDriveFileIcon"></svg><span>main.c</span>
          </button>
        </div>
      </div>
    </div>`);
  t.after(() => window.close());
  const rows = readRows(window.document, window);
  assert.deepEqual(rows?.map(({ kind, name, path }) => ({ kind, name, path })), [
    { kind: 'folder', name: 'root', path: 'root' },
    { kind: 'file', name: 'main.c', path: 'root/main.c' },
  ], 'an expanded root with one file button should expose exactly the folder and its named file');
});
