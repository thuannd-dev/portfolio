import type { ReactNode } from 'react';
import { ProjectBackdropSvg } from './project-backdrop-svg';
import styles from './project-preview.module.css';

interface ScorecardPreviewProps {
  children: ReactNode;
  label: string;
  indexText?: string;
}

export function ScorecardPreview({ children, label, indexText = '04' }: ScorecardPreviewProps) {
  return (
    <div className={styles.scorecard} data-device="scorecard">
      <ProjectBackdropSvg indexText={indexText} device="scorecard" visible />
      <div className={styles.sheet}>{children}</div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
