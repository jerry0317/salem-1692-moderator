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
  <span className={`oc-cat ${className}`} style={{ ['--s' as string]: `${size}px` } as React.CSSProperties} role="img" aria-label={label}>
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
  /** In-world phase name, e.g. "The second night". Set in Fell italic. */
  title: React.ReactNode;
  /** Room code, set in sans lining figures. */
  roomCode?: string;
  /** Prefix before the code: "Room" (default) or "Hosting". */
  codePrefix?: string;
  /** Replaces the room code slot (e.g. the player's name). */
  right?: React.ReactNode;
  className?: string;
}
export const RunningHead: React.FC<RunningHeadProps> = ({ phase, title, roomCode, codePrefix = 'Room', right, className = '' }) => {
  const Emblem = phase === 'night' ? CrescentArt : phase === 'end' ? SnuffedArt : SunArt;
  return (
    <div className={`oc-head ${className}`}>
      <span className="oc-head__phase">
        <Emblem className="oc-head__emblem" />
        <span>{title}</span>
      </span>
      <span className="oc-head__right">
        {right ?? (roomCode ? (<>{codePrefix} <span className="oc-head__code">{roomCode.toUpperCase()}</span></>) : null)}
      </span>
    </div>
  );
};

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
      <span className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>accuses</span>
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
