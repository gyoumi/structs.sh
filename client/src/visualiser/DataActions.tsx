import { useEffect } from 'react';
import { Button } from '@ui-sdk/react/button';
import { CheckIcon, ClearIcon, LinkIcon, ShuffleIcon } from '@/ui/icons';
import { assertNever, useMachine } from '@/ui/useMachine';
import { useSession } from './useVisualiser';
import { shareLink, Topic } from './topics';
import styles from './DataActions.module.css';

type CopyState = { status: 'idle' } | { status: 'copied' } | { status: 'failed' };
type CopyEvent = { type: 'copied' } | { type: 'failed' } | { type: 'reset' };

const copyTransition = (_state: CopyState, event: CopyEvent): CopyState => {
  switch (event.type) {
    case 'copied':
      return { status: 'copied' };
    case 'failed':
      return { status: 'failed' };
    case 'reset':
      return { status: 'idle' };
    default:
      return assertNever(event);
  }
};

const CopyLink = ({ topic }: { topic: Topic }) => {
  const session = useSession();
  const [state, send] = useMachine<CopyState, CopyEvent>({ status: 'idle' }, copyTransition);

  useEffect(() => {
    if (state.status === 'idle') return undefined;
    const timer = setTimeout(() => send({ type: 'reset' }), 2000);
    return () => clearTimeout(timer);
  }, [state.status, send]);

  const copy = () => {
    // Outside a secure context there is no clipboard, and touching it throws before any promise exists.
    Promise.resolve()
      .then(() =>
        navigator.clipboard.writeText(
          shareLink(topic.slug, session.state ?? session.data, window.location.origin)
        )
      )
      .then(() => send({ type: 'copied' }))
      .catch(() => send({ type: 'failed' }));
  };

  return (
    <Button className={styles.utility} onClick={copy}>
      {state.status === 'copied' ? <CheckIcon size={16} /> : <LinkIcon size={16} />}
      <span aria-live="polite">
        {state.status === 'idle' && (
          <>
            Copy <span className={styles.utilityNoun}>link</span>
          </>
        )}
        {state.status === 'copied' && 'Link copied'}
        {state.status === 'failed' && 'Couldn’t copy'}
      </span>
    </Button>
  );
};

const DataActions = ({ topic }: { topic: Topic }) => {
  const session = useSession();
  return (
    <div className={styles.utilities}>
      <Button className={styles.utility} onClick={session.generate}>
        <ShuffleIcon size={16} />
        New <span className={styles.utilityNoun}>{topic.noun}</span>
      </Button>
      <Button className={styles.utility} onClick={session.clear}>
        <ClearIcon size={16} />
        Clear
      </Button>
      <CopyLink topic={topic} />
    </div>
  );
};

export default DataActions;
