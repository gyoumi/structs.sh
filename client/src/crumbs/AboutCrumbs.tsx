import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';
import { InfoIcon } from '@/ui/icons';
import styles from './Crumbs.module.css';

/** The info button that spells out the Structs CRUMBS name. */
export const AboutCrumbs = () => (
  <Tooltip delay={150} toggleable type="description">
    <TooltipTrigger
      render={
        <button type="button" className={styles.infoButton} aria-label="About Structs CRUMBS">
          <InfoIcon size={12} />
        </button>
      }
    />
    <TooltipContent
      className={styles.aboutTip}
      side="bottom"
      align="center"
      sideOffset={10}
      collisionPadding={12}
    >
      <p>
        Structs CRUMBS stands for <b>C</b>oding <b>R</b>iddles <b>U</b>sing/<b>M</b>anipulating{' '}
        <b>B</b>asic <b>S</b>tructures.
      </p>
      <p>
        A new crumb every day: set up an algorithm’s input to meet the goal, then watch it run.
        Three tries, best one counts.
      </p>
    </TooltipContent>
  </Tooltip>
);
