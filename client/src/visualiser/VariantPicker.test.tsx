// @vitest-environment jsdom
import '@/test/setup';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PACKED, refusalMessage } from '@/test/hashTableReinsert';
import { resetCanvases, setUpHashTableEnvironment, table } from '@/test/hashTableVisualiser';
import { K } from '@/test/hashTables';
import { canvasThemes } from './canvasThemes';
import Operations from './Operations';
import { VisualiserSession } from './session';
import { findTopic, type TopicSlug } from './topics';
import { SessionContext } from './useVisualiser';
import VariantPicker from './VariantPicker';

/**
 * The header's picker beside the page's Operations panel, over a real session ("Where a refusal shows, on every page" in
 * 11c, section 28 of docs/structs-compiler.md). A refused switch is said once, on the panel's error line, and the picker
 * has no line of its own.
 */

setUpHashTableEnvironment();

const CANT_OPEN = 'Couldn’t load the C code. Try again.';

let session: VisualiserSession;

beforeEach(() => {
  resetCanvases();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  session.dispose();
  vi.restoreAllMocks();
});

const show = (slug: TopicSlug, state: unknown) => {
  const topic = findTopic(slug);
  if (!topic?.variants) throw new Error(`test setup: ${slug} should have variants to pick from`);
  session = new VisualiserSession();
  session.attach(topic.title, canvasThemes.light, { kind: 'state', state }, undefined, true);
  render(
    <MemoryRouter initialEntries={[`/visualiser/${slug}?op=insert`]}>
      <SessionContext.Provider value={session}>
        <header>
          <VariantPicker variants={topic.variants} />
        </header>
        <Operations topic={topic} />
      </SessionContext.Provider>
    </MemoryRouter>
  );
};

const picker = () => screen.getByRole('banner');
const pick = (name: string) => fireEvent.click(within(picker()).getByRole('radio', { name }));
const picked = () => within(picker()).getByRole('radio', { checked: true }).textContent;
/** Every line that announces something, wherever it is, and whether the picker's header holds it. */
const said = () =>
  screen
    .getAllByRole('status')
    .map((line) => `${picker().contains(line) ? 'picker' : 'Operations'}: ${line.textContent}`);

describe('a switch the page refuses', () => {
  it('on a heap whose C can’t open: said in Operations alone, until a later switch runs', () => {
    show('heaps', { order: 'max', items: [9, 4, 7] });
    expect(said(), 'a max-heap, before any pick: the lines on the page').toEqual(['Operations: ']);

    const compile = vi.spyOn(WebAssembly, 'Module').mockImplementation(function refused() {
      throw new RangeError('The test refused to compile it.');
    } as unknown as typeof WebAssembly.Module);
    pick('Min-heap');
    const refused = 'Min-heap picked while min_heap.c can’t compile';
    expect(said(), `${refused}: the lines on the page`).toEqual([`Operations: ${CANT_OPEN}`]);
    expect(picked(), `${refused}: the order still picked`).toBe('Max-heap');
    expect(session.state, `${refused}: the heap, as it was`).toEqual({
      order: 'max',
      items: [9, 4, 7],
    });

    compile.mockRestore();
    pick('Min-heap');
    const ran = 'Min-heap picked again once min_heap.c can compile';
    expect(said(), `${ran}: no message left`).toEqual(['Operations: ']);
    expect(picked(), `${ran}: the order picked`).toBe('Min-heap');
  });

  it('on a hash table that would lose a key: said in Operations alone, until a later switch runs', () => {
    show('hash-tables', PACKED);
    expect(picked(), 'the packed linear table: the strategy picked').toBe('Linear probing');
    pick('Quadratic probing');
    const refused = 'Quadratic probing picked on 0, 11, …, 66, where 66 doesn’t fit';
    expect(said(), `${refused}: the lines on the page`).toEqual([
      `Operations: ${refusalMessage(66, 'quadratic', 'linear')}`,
    ]);
    expect(picked(), `${refused}: the strategy still picked`).toBe('Linear probing');

    pick('Separate chaining');
    const ran = 'then Separate chaining, which every key fits';
    expect(said(), `${ran}: no message left`).toEqual(['Operations: ']);
    expect(picked(), `${ran}: the strategy picked`).toBe('Separate chaining');
  });
});

it('follows a table of another strategy, however it is loaded, and Clear and New keep it', () => {
  show('hash-tables', { strategy: 'double', slots: table({ 1: K(12) }) });
  expect(picked(), 'opened on a double hashing table').toBe('Double hashing');
  act(() => session.clear());
  expect(picked(), 'then Clear').toBe('Double hashing');
  act(() => session.generate());
  expect(picked(), 'then New').toBe('Double hashing');
});

it('picking the option already picked runs nothing', () => {
  show('hash-tables', PACKED);
  const run = vi.spyOn(session, 'run');
  pick('Linear probing');
  expect(run, 'Linear probing clicked on a linear table: commands run').not.toHaveBeenCalled();
});
