import { FormEvent, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useMediaQuery, usePrefersReducedMotion, useSession, useSnapshot } from './useVisualiser';

const STACKED_LAYOUT_QUERY = '(max-width: 860px)';

const friendlyError = (message: string): string => {
  if (message.startsWith('Invalid arguments') || message === 'Argument(s) missing') {
    return 'Fill in every box first.';
  }
  if (message.includes('positive integer')) return 'Use whole numbers only.';
  if (message.includes('between 0 and 99')) return 'Values need to be between 0 and 99.';
  return message;
};

const isWholeNumbers = (arg: string, text: string): boolean =>
  arg.endsWith('s')
    ? text
        .split(/,| /g)
        .filter((part) => part !== '')
        .every((part) => /^\d+$/.test(part))
    : /^\d+$/.test(text);

const faultyBoxes = (error: string, args: string[], input: string[]): boolean[] => {
  let faulty = args.map(() => true);
  if (error === 'Fill in every box first.') {
    faulty = args.map((_, i) => (input[i] ?? '').trim() === '');
  } else if (error === 'Use whole numbers only.') {
    faulty = args.map((arg, i) => !isWholeNumbers(arg, input[i] ?? ''));
  } else if (error === 'Values need to be between 0 and 99.') {
    faulty = args.map((arg) => arg === 'value' || arg === 'values');
  }
  return faulty.some(Boolean) ? faulty : args.map(() => true);
};

export const maxIndexFor = (args: string[], size: number): number | undefined => {
  if (!args.includes('index')) return undefined;
  return args.includes('value') ? size : size - 1;
};

const indexError = (args: string[], input: string[], size: number): string => {
  const max = maxIndexFor(args, size);
  const index = input[args.indexOf('index')] ?? '';
  if (max === undefined || !/^\d+$/.test(index) || Number(index) <= max) return '';
  if (max < 0) return 'The list is empty, so there is nothing to remove.';
  return max === 0 ? 'Index needs to be 0.' : `Index needs to be between 0 and ${max}.`;
};

/** The error the panel's own last run showed, with the boxes it marked, so later errors can replace it. */
type OwnError =
  | { status: 'none' }
  | { status: 'shown'; id: number; text: string; invalid: boolean[] };

export const useOperation = (command: string) => {
  const session = useSession();
  const args = useSnapshot((s) => s.documentation[command]?.args) ?? [];
  const operationError = useSnapshot((s) => s.operationError);
  const stacked = useMediaQuery(STACKED_LAYOUT_QUERY);
  const reducedMotion = usePrefersReducedMotion();
  const [values, setValues] = useState<string[]>(() => args.map(() => ''));
  const [ownError, setOwnError] = useState<OwnError>({ status: 'none' });
  const errorRef = useRef<HTMLParagraphElement>(null);

  const own =
    operationError.status === 'shown' &&
    ownError.status === 'shown' &&
    ownError.id === operationError.id
      ? ownError
      : null;
  const error =
    operationError.status === 'shown' ? (own?.text ?? friendlyError(operationError.message)) : '';
  const invalid = own?.invalid ?? [];

  const errorId = operationError.status === 'shown' ? operationError.id : null;
  const errorSeenAtMount = useRef(errorId);
  const revealError = useEffectEvent(() => {
    errorRef.current?.scrollIntoView({
      block: 'nearest',
      behavior: reducedMotion ? 'instant' : 'smooth',
    });
  });
  useEffect(() => {
    if (errorId !== null && errorId !== errorSeenAtMount.current) revealError();
  }, [errorId]);

  const setValue = (index: number, value: string) => {
    setValues((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
    session.dismissOperationError();
  };

  /** Remembers the error the session now shows as this panel's own, with the boxes to mark. */
  const markOwnError = (text: string, marked: boolean[]) => {
    const shown = session.getSnapshot().operationError;
    if (shown.status === 'shown') {
      setOwnError({ status: 'shown', id: shown.id, text, invalid: marked });
    }
  };

  const run = (override?: string[]): boolean => {
    const input = override ?? args.map((_, i) => (values[i] ?? '').trim());
    const outOfRange = indexError(args, input, session.data.length);
    if (outOfRange) {
      session.showOperationError(command, outOfRange);
      const indexBoxes = args.map((arg) => arg === 'index');
      markOwnError(outOfRange, indexBoxes);
      return false;
    }
    const message = session.run(command, input);
    if (message) {
      let friendly = friendlyError(message);
      if (friendly === 'Fill in every box first.' && input.every((text) => text.trim() !== '')) {
        friendly = 'Use whole numbers only.';
      }
      markOwnError(friendly, faultyBoxes(friendly, args, input));
      return false;
    }
    setValues(args.map(() => ''));
    setOwnError({ status: 'none' });
    return true;
  };

  const revealDrawing = () => {
    if (!stacked) return;
    document.getElementById('visualiser-container')?.scrollIntoView({
      block: 'nearest',
      behavior: reducedMotion ? 'instant' : 'smooth',
    });
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (run()) revealDrawing();
  };

  return { args, values, setValue, error, errorId, invalid, errorRef, run, onSubmit };
};
