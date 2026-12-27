import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { it } from 'node:test';
import { readDialog, readRows } from './filesPage.ts';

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

it('reads delete dialog titles for nothing selected, files (preserving spaces) and folders', (t) => {
  const cases = [
    ['Nothing selected to delete', { status: 'delete', target: { kind: 'nothing' } }],
    ['Are you sure you want to delete file " pad.c"?', { status: 'delete', target: { kind: 'file', name: ' pad.c' } }],
    ['Are you sure you want to delete folder "work"?', { status: 'delete', target: { kind: 'folder', name: 'work' } }],
    ['Unexpected title', { status: 'unknown', title: 'Unexpected title' }],
  ];
  for (const [title, expected] of cases) {
    const { window } = new JSDOM(`<div role="dialog"><h2>${title}</h2></div>`);
    t.after(() => window.close());
    assert.deepEqual(readDialog(window.document), expected, `readDialog for title ${JSON.stringify(title)}`);
  }
});
