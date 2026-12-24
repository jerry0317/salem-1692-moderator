import React from 'react';
import { CatArt, CrescentArt, ManiculeArt, SnuffedArt, SunArt } from './art';
import { WaxSeal } from './WaxSeal';
import type { Phase } from './types';

/* ---------------- BlackCatToken ---------------- */
export interface BlackCatTokenProps {
  size?: number;
  /** Accessible label; defaults to "The Black Cat". */
  label?: string;
  className?: string;
}
/** Round turned-wood token (round so it never reads as a card). */
export const BlackCatToken: React.FC<BlackCatTokenProps> = ({ size = 58, label = 'The Black Cat', className = '' }) => (
  <span className={`oc-cat${size < 40 ? ' oc-cat--sm' : ''} ${className}`} style={{ ['--s' as string]: `${size}px` } as React.CSSProperties} role="img" aria-label={label}>
    <CatArt />
  </span>
);

/* ---------------- RoomCode ---------------- */
export interface RoomCodeProps {
  code: string;
  size?: 'lg' | 'sm';
  className?: string;
}
/** Wood-type sorts, Alegreya Sans lining figures (never Fell old-style). */
export const RoomCode: React.FC<RoomCodeProps> = ({ code, size = 'lg', className = '' }) => {
  const chars = code.toUpperCase().split('');
  return (
    <span className={`oc-code oc-code--${size} ${className}`} role="img" aria-label={`Room code ${chars.join(' ')}`}>
      {chars.map((c, i) => <span key={i} className="oc-code__sort" aria-hidden="true">{c}</span>)}
    </span>
  );
};

/* ---------------- RunningHead ---------------- */
export interface RunningHeadProps {
  phase: Phase;
  /** In-world phase name, e.g. "The second night". Fell italic. Wraps; never truncates. */
  title: React.ReactNode;
  /** The player's seat chip (see <SeatChip>). */
  seat?: React.ReactNode;
  /** Swap the emblem for the dawn sun (town wins). */
  dawn?: boolean;
  className?: string;
}
/** [emblem] [title, wraps to a second line if ever needed] [seat chip]. Shows no role-derived state. */
export const RunningHead: React.FC<RunningHeadProps> = ({ phase, title, seat, dawn = false, className = '' }) => {
  const Emblem = dawn ? SunArt : phase === 'night' ? CrescentArt : phase === 'end' ? SnuffedArt : SunArt;
  return (
    <div className={`oc-head ${className}`}>
      <Emblem className="oc-head__emblem" />
      <p className="oc-head__title">{title}</p>
      {seat ? <span className="oc-head__right">{seat}</span> : <span />}
    </div>
  );
};

/* ---------------- SeatChip ---------------- */
export interface SeatChipProps {
  name: string;
  /** Shows a dagger after the name. */
  dead?: boolean;
  /** Shows a small flame mark: this phone keeps the record. */
  host?: boolean;
  onClick?: () => void;
  className?: string;
}
/** The player's name as a 44px chip in the running head. The name ellipsizes; the head title never does. */
export const SeatChip: React.FC<SeatChipProps> = ({ name, dead = false, host = false, onClick, className = '' }) => (
  <button
    type="button"
    className={`oc-seat ${className}`}
    onClick={onClick}
    aria-haspopup="dialog"
    aria-label={`${name}${dead ? ', dead' : ''}${host ? ', hosting' : ''}. Your seat`}
  >
    {host && <svg className="oc-seat__host" viewBox="0 0 10 16" aria-hidden="true"><path d="M5 .5 C6.6 4 9.2 7 9 10.6 C8.8 13.6 7 15.5 5 15.5 C3 15.5 1.2 13.6 1 10.6 C.8 7 3.4 4 5 .5Z" fill="currentColor" /></svg>}
    <span className="oc-seat__name">{name}</span>
    {dead && <span className="oc-seat__mark" aria-hidden="true">†</span>}
    <svg className="oc-seat__caret" viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 3.5 L5 7 L8.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
  </button>
);

/* ---------------- AccusationSlip ---------------- */
export interface AccusationSlipProps {
  accuser: React.ReactNode;
  accused: React.ReactNode;
  /** Plain-language next step under the cry. */
  note?: React.ReactNode;
  /** Show a wax seal (accusation accepted / on the record). */
  sealed?: boolean;
  /** Extra content inside the slip (e.g. face-down cards to pick, a Withdraw button). */
  children?: React.ReactNode;
  className?: string;
}
/** Torn court-paper slip: "Accuser [manicule] Accused". */
export const AccusationSlip: React.FC<AccusationSlipProps> = ({ accuser, accused, note, sealed = false, children, className = '' }) => (
  <section className={`oc-slip ${className}`} aria-label="Accusation">
    <p className="oc-slip__cry">
      <span>{accuser}</span>
      <ManiculeArt className="oc-slip__hand" />
      <span className="sr-only">accuses</span>
      <span>{accused}</span>
    </p>
    {note && <p className="oc-slip__note">{note}</p>}
    {children && <div className="oc-slip__body">{children}</div>}
    {sealed && <WaxSeal className="oc-slip__seal" size={38} stamp label="Sealed" />}
  </section>
);

/* ---------------- RecordFact ---------------- */
export interface RecordFactProps {
  children: React.ReactNode;
  label?: string;
  className?: string;
}
/** "From the record": something to read at night so a long stare gives nothing away. */
export const RecordFact: React.FC<RecordFactProps> = ({ children, label = 'From the record', className = '' }) => (
  <aside className={`oc-record ${className}`}>
    <span className="oc-record__label">{label}</span>
    <p className="oc-record__text">{children}</p>
  </aside>
);

/* ---------------- Ledger ---------------- */
export interface LedgerProps {
  rows: { label: React.ReactNode; value: React.ReactNode }[];
  className?: string;
}
/** Leader-dot ledger for the end screen ("Days the court sat .... 3"). */
export const Ledger: React.FC<LedgerProps> = ({ rows, className = '' }) => (
  <ul className={`oc-ledger ${className}`}>
    {rows.map((r, i) => <li key={i}><span>{r.label}</span><b>{r.value}</b></li>)}
  </ul>
);
