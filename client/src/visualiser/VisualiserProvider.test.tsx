// @vitest-environment jsdom
import '@/test/setup';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { calls } from '@/test/FakeSession';
import { VisualiserProvider } from './VisualiserProvider';
import { topics, type Topic } from './topics';
import { useSession } from './useVisualiser';

/**
 * No page waits for crumbs.wasm ("The page on it (10b)" in section 27 of docs/structs-compiler.md):
 * VisualiserProvider makes every topic's session on the first render, with no loading notice.
 *
 * The session is the repo's FakeSession (the real one needs an SVG layout); this test records
 * which topic it was attached to. `loadCrumbs` never finishes, so a page that waited would show.
 */

const mocks = vi.hoisted(() => ({
  attached: [] as string[],
  loadCrumbs: vi.fn<() => Promise<unknown>>(),
}));

vi.mock('@/visualiser/session', async () => {
  const { FakeSession } = await import('@/test/FakeSession');
  class RecordingSession extends FakeSession {
    attach(...args: Parameters<InstanceType<typeof FakeSession>['attach']>) {
      mocks.attached.push(args[0]);
      super.attach(...args);
    }
  }
  return { VisualiserSession: RecordingSession };
});

vi.mock('@/Services/crumbs/crumbs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/Services/crumbs/crumbs')>()),
  loadCrumbs: mocks.loadCrumbs,
}));

/** A child that needs a live SessionContext: useSession() throws without one. */
const SessionChild = () => {
  useSession();
  return <p>drawing area</p>;
};

/** Renders the provider into a container watched from before the first render, so a notice that flashes and goes is still seen. */
const renderProvider = (topic: Topic) => {
  const container = document.body.appendChild(document.createElement('div'));
  const observer = new MutationObserver(() => {});
  observer.observe(container, { childList: true, subtree: true });
  render(
    <MemoryRouter initialEntries={[`/visualiser/${topic.slug}`]}>
      <Routes>
        <Route
          path="/visualiser/:topic/:data?"
          element={
            <VisualiserProvider topic={topic} canvasTheme={{}}>
              <SessionChild />
            </VisualiserProvider>
          }
        />
      </Routes>
    </MemoryRouter>,
    { container }
  );
  /** Every element with a role="status" or role="alert" that was ever added, even if since removed. */
  const flashed = () =>
    observer
      .takeRecords()
      .flatMap((record) => [...record.addedNodes])
      .filter((node): node is Element => node instanceof Element)
      .flatMap((node) => [node, ...node.querySelectorAll('*')])
      .map((element) => element.getAttribute('role'))
      .filter((role) => role === 'status' || role === 'alert');
  return { container, flashed };
};

beforeEach(() => {
  mocks.attached.length = 0;
  mocks.loadCrumbs.mockReset().mockReturnValue(new Promise(() => {}));
});

afterEach(() => {
  cleanup();
  calls.length = 0;
});

describe('VisualiserProvider', () => {
  test.each(topics)(
    '$slug: its session is made on the first render, with no loading notice, and crumbs.wasm is never loaded',
    (topic) => {
      const { container, flashed } = renderProvider(topic);
      const { slug, title } = topic;
      expect(
        screen.queryByText('drawing area'),
        `${slug}: children that need the session should be mounted right after the first render; the page shows "${container.textContent}"`
      ).not.toBeNull();
      expect(
        flashed(),
        `${slug}: elements with role=status or role=alert ever added (a loading or Retry notice)`
      ).toEqual([]);
      expect(container.textContent, `${slug}: everything the provider shows`).toBe('drawing area');
      expect(
        mocks.attached,
        `${slug}: topics a session was attached to after the first render`
      ).toEqual([title]);
      expect(mocks.loadCrumbs, `${slug}: loadCrumbs() calls`).not.toHaveBeenCalled();
    }
  );
});
