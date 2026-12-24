import * as RadioGroup from '@radix-ui/react-radio-group';
import styles from '@/styles/Configuration.module.css';

export const FieldSelects = ({ children }: { children: React.ReactNode }) => (
  <div style={{ paddingTop: '10px', fontSize: '0.8rem' }}>
    <RadioGroup.Root className={styles.RadioGroupRoot} value="Stub">
      {children}
    </RadioGroup.Root>
  </div>
);

export const FieldRow = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className={styles.configuratorField}>
    <span>{label}</span>
    {children}
  </div>
);

export const ImpossibleRole = ({ structure }: { structure: string }) => (
  <div className={styles.configuratorField}>
    <span>
      <span className={styles.highlightError}>Error:</span> No possible{' '}
      <span className={styles.highlightLinkedList}>{structure}</span> annotation can be made.
    </span>
  </div>
);
