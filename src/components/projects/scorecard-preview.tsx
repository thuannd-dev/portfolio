import type { ReactNode } from 'react';
import styles from './project-preview.module.css';

export function ScorecardPreview({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className={styles.scorecard} data-device="scorecard">
      <div className={styles.sheet}>{children}</div>
      <span aria-hidden="true" className={styles.caption}>{label}</span>
    </div>
  );
}
