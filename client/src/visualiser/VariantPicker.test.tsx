// @vitest-environment jsdom
import '@/test/setup';
import { afterEach, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { VisualiserSession } from './session';
import { findTopic } from './topics';
import { SessionContext } from './useVisualiser';
import VariantPicker from './VariantPicker';

const REFUSAL = 'Couldn’t load the C code. Try again.';

afterEach(cleanup);

/** The heap's picker on a max-heap whose session answers each switch with the next of `answers`. */
const showPicker = (answers: string[]) => {
  const ran: string[] = [];
  let order = 'max';
  const listeners = new Set<() => void>();
  const session = {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get state() {
      return { order, items: [] };
    },
    run(command: string) {
      const answer = answers[ran.length];
      ran.push(command);
      if (answer === '') order = command === 'switchToMin' ? 'min' : 'max';
      listeners.forEach((listener) => listener());
      return answer;
    },
  };
  const { variants } = findTopic('heaps')!;
  render(
    <SessionContext value={session as unknown as VisualiserSession}>
      <VariantPicker variants={variants!} />
    </SessionContext>
  );
  return ran;
};

const pick = (name: string) => fireEvent.click(screen.getByRole('radio', { name }));
const checked = () => screen.getByRole('radio', { checked: true }).textContent;

it('says why a switch was refused, and stops once a later one runs', () => {
  const ran = showPicker([REFUSAL, '']);
  expect(screen.getByRole('status').textContent, 'before any pick: no message').toBe('');

  pick('Min-heap');
  expect(screen.getByRole('status').textContent, 'a refused switch to Min-heap: the message').toBe(
    REFUSAL
  );
  expect(checked(), 'a refused switch to Min-heap: the order still picked').toBe('Max-heap');

  pick('Min-heap');
  expect(ran, 'Min-heap picked twice: what ran').toEqual(['switchToMin', 'switchToMin']);
  expect(screen.getByRole('status').textContent, 'the second try ran: no message left').toBe('');
  expect(checked(), 'the second try ran: the order picked').toBe('Min-heap');
});
