import React from 'react';
import styles from './diagnosis-label.scss';

interface DiagnosisLabelProps {
  display: string;
  icd11Code?: string;
  /** Shortens the name (not the code) to this many characters. */
  maxLength?: number;
}

/** A diagnosis name preceded by its ICD-11 code in bold: "**1A90** Chancroid". */
export function DiagnosisLabel({ display, icd11Code, maxLength }: DiagnosisLabelProps) {
  const name = display ?? '';
  const shownName = maxLength && name.length > maxLength ? `${name.substring(0, maxLength)}...` : name;

  return (
    <span className={styles.label}>
      {icd11Code ? <span className={styles.code}>{icd11Code}</span> : null}
      <span>{shownName}</span>
    </span>
  );
}
