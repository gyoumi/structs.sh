import { Crumb, crumbTitle } from './crumb';
import styles from './Crumbs.module.css';

type Intro = { title: string; rule: string };

const passes = (count: number) => `${count} ${count === 1 ? 'pass' : 'passes'}`;

const introFor = (crumb: Crumb): Intro => {
  switch (crumb.template) {
    case 'linked-list-index-drift':
      return {
        title: 'Rebuild the linked list',
        rule: 'Turn start into the target list with insert and delete. Cost is operations + nodes walked; lower wins.',
      };
    case 'bubble-exact-passes':
      return {
        title: `Finish bubble sort in ${passes(crumb.targetPasses)}`,
        rule: `Take exactly ${passes(crumb.targetPasses)}, then make as many swaps as you can.`,
      };
    case 'insertion-beats-merge':
      return {
        title: 'Let insertion sort win',
        rule: 'Make fewer comparisons than merge sort, then score more out-of-order pairs.',
      };
    case 'avl-most-rotations':
      return {
        title: 'Keep the AVL tree spinning',
        rule: 'Insert in order for as many rotations as you can. A double rotation counts as two.',
      };
    case 'bst-forced-order':
      return {
        title: 'Build the target BST',
        rule: 'Insert in order to match the target tree, then make the longest increasing run you can.',
      };
    case 'upset-bst-beats-avl':
      return {
        title: 'Let the BST win',
        rule: "Pass fewer nodes than the AVL tree when inserting in order. Score the gap; rotations don't count.",
      };
    case 'quicksort-most-comparisons':
    default:
      return {
        title: 'Keep quicksort comparing',
        rule: 'Make as many comparisons as you can. Leftmost number is always the pivot.',
      };
  }
};

/** The crumb's header, title, and rule, with its streak badge. */
export const CrumbIntro = ({ crumb, streak }: { crumb: Crumb; streak?: number }) => {
  const { title, rule } = introFor(crumb);
  return (
    <div className={styles.intro}>
      <div className={styles.introHeader}>
        <div className={styles.eyebrow}>
          {`Crumb #${crumb.number}${crumb.date ? ` · ${crumb.date}` : ''} · ${crumbTitle(
            crumb.template
          )}`}
        </div>
        {streak !== undefined && streak > 0 && (
          <output aria-label="Streak" className={styles.streakBadge}>
            {streak} {streak === 1 ? 'day' : 'days'} 🔥
          </output>
        )}
      </div>
      <section aria-label="Crumb rules" className={styles.rules}>
        <h1 className={styles.title}>{title}</h1>
        {'\n'}
        <p className={styles.rule}>{rule}</p>
      </section>
    </div>
  );
};
