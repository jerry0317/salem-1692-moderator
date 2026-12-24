import React from 'react';
import type { TryalType } from './types';

export type PipRole = TryalType | 'HIDDEN';

export interface RolePipProps {
  role: PipRole;
  /** Height in px (min 20). Width is 0.7x. */
  size?: number;
  /** Override the accessible label. */
  label?: string;
  className?: string;
}

const LABEL: Record<string, string> = {
  WITCH: 'Witch, revealed',
  CONSTABLE: 'Constable, revealed',
  NOT_A_WITCH: 'Not a Witch, revealed',
  HIDDEN: 'Hidden card',
};

/**
 * Role pip. Silhouette + interior mark + colour, so it reads without colour:
 * Not a Witch = gabled, ring; Constable = arched, staff; Witch = swallowtail, X; Hidden = carved lozenge.
 */
export const RolePip: React.FC<RolePipProps> = ({ role, size = 22, label, className = '' }) => {
  const h = Math.max(20, size);
  const w = Math.round(h * 0.72);
  const r = String(role);
  return (
    <svg className={`oc-pip ${className}`} width={w} height={h} viewBox="0 0 18 25" role="img" aria-label={label ?? LABEL[r] ?? r}>
      {r === 'NOT_A_WITCH' && (<>
        <path d="M0.5 7.5 L9 0.8 L17.5 7.5 V24.5 H0.5 Z" fill="#EFDDB4" />
        <circle cx="9" cy="15" r="4" fill="none" stroke="#24180F" strokeWidth="2" />
      </>)}
      {r === 'CONSTABLE' && (<>
        <path d="M0.5 24.5 V9 A8.5 8.5 0 0 1 17.5 9 V24.5 Z" fill="#7DBBA9" />
        <path d="M9 6.5 V21" stroke="#0E201C" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="9" cy="6.5" r="2" fill="#0E201C" />
      </>)}
      {r === 'WITCH' && (<>
        <path d="M0.5 0.5 H17.5 V24.5 L9 19 L0.5 24.5 Z" fill="#E2573C" />
        <path d="M5 6 L13 14 M13 6 L5 14" stroke="#2A0D07" strokeWidth="2.2" strokeLinecap="round" />
      </>)}
      {r === 'HIDDEN' && (<>
        <rect x="1" y="1" width="16" height="23" rx="2" fill="#1E1710" stroke="#7A6650" strokeWidth="1.5" />
        <path d="M9 6 L13 12.5 L9 19 L5 12.5 Z" fill="none" stroke="#7A6650" strokeWidth="1.3" />
      </>)}
    </svg>
  );
};

/** A row of pips, with an optional separator after the first `revealedCount` (revealed | hidden). */
export const RolePips: React.FC<{ roles: PipRole[]; size?: number; separateAfter?: number; label?: string }> = ({ roles, size = 22, separateAfter, label }) => (
  <span className="oc-pips" role="group" aria-label={label}>
    {roles.map((r, i) => (
      <React.Fragment key={i}>
        {separateAfter !== undefined && i === separateAfter && i > 0 && <i className="oc-pips__sep" aria-hidden="true" />}
        <RolePip role={r} size={size} />
      </React.Fragment>
    ))}
  </span>
);

/** Compact legend: what each pip means. */
export const PipLegend: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`oc-legend ${className}`} aria-hidden="true">
    <span><RolePip role="NOT_A_WITCH" size={20} />Not a Witch</span>
    <span><RolePip role="CONSTABLE" size={20} />Constable</span>
    <span><RolePip role="WITCH" size={20} />Witch</span>
    <span><RolePip role="HIDDEN" size={20} />Hidden</span>
  </div>
);
