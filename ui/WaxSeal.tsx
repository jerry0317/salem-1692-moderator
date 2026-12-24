import React from 'react';
import { SealArt } from './art';

export interface WaxSealProps {
  size?: number;
  /** Play the stamp-down animation on mount (550ms overshoot). */
  stamp?: boolean;
  /** Delay before the stamp, ms. */
  delay?: number;
  /** Accessible label; omit for decorative seals. */
  label?: string;
  className?: string;
}

/** Sealing wax with an impressed flame. Means: this is on the record. */
export const WaxSeal: React.FC<WaxSealProps> = ({ size = 40, stamp = false, delay = 0, label, className = '' }) => (
  <span
    className={`oc-seal${stamp ? ' oc-seal--stamp' : ''} ${className}`}
    style={{ width: size, height: size, ['--oc-seal-delay' as string]: `${delay}ms` } as React.CSSProperties}
    role={label ? 'img' : undefined}
    aria-label={label}
    aria-hidden={label ? undefined : true}
  >
    <SealArt width={size} height={size} />
  </span>
);
