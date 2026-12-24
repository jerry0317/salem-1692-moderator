import React from 'react';
import { CardBackArt, LanternArt, MeetingHouseArt, PoppetArt } from './art';
import { WaxSeal } from './WaxSeal';
import type { TryalType } from './types';

export type CardSize = 'lg' | 'sm' | 'xs';

const FACE: Record<string, { name: string; verse: string }> = {
  WITCH: { name: 'Witch', verse: "Signed in the Devil's book" },
  CONSTABLE: { name: 'Constable', verse: 'Keeps the night watch' },
  NOT_A_WITCH: { name: 'Not a Witch', verse: 'Of good report' },
};

export const tryalName = (type: TryalType): string => FACE[String(type)]?.name ?? String(type);

/** The face of a Tryal card. Use inside <Peek secret> or <TryalCard>. */
export const TryalFace: React.FC<{ type: TryalType; className?: string }> = ({ type, className = '' }) => {
  const t = String(type);
  const f = FACE[t] ?? { name: t, verse: '' };
  return (
    <div className={`oc-face oc-face--${t} ${className}`}>
      {t === 'WITCH' && (
        <svg className="oc-face__frame" viewBox="0 0 154 216" preserveAspectRatio="none" aria-hidden="true">
          <rect x="1" y="1" width="152" height="214" fill="none" stroke="#7E2A1C" strokeWidth="1.2" strokeDasharray="9 3 2 3" />
        </svg>
      )}
      {t === 'CONSTABLE' && (
        <svg className="oc-face__frame" viewBox="0 0 154 216" preserveAspectRatio="none" aria-hidden="true">
          <rect x="1" y="1" width="152" height="214" fill="none" stroke="#2F5A50" strokeWidth="1.2" strokeDasharray="1.5 4" />
        </svg>
      )}
      {t === 'WITCH' && <PoppetArt className="oc-face__art" />}
      {t === 'CONSTABLE' && <LanternArt className="oc-face__art" />}
      {t === 'NOT_A_WITCH' && <MeetingHouseArt className="oc-face__art" />}
      <div className="oc-face__name">{f.name}</div>
      {f.verse && <div className="oc-face__verse">{f.verse}</div>}
    </div>
  );
};

/** Carved lampblack card back. */
export const TryalBack: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`oc-back ${className}`}><CardBackArt /></div>
);

export interface TryalCardProps {
  type: TryalType;
  /** Face up (public). Changing false→true flips the card. */
  revealed: boolean;
  size?: CardSize;
  /** Stamp a wax seal on the corner (on the record). */
  sealed?: boolean;
  /** Disable the flip animation (instant swap). */
  noFlip?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * A Tryal card that is either face down or turned before the court.
 * For a private hold-to-read card, use <Peek cover={<TryalBack/>} secret={<TryalFace/>}/>.
 */
export const TryalCard: React.FC<TryalCardProps> = ({ type, revealed, size = 'lg', sealed = false, noFlip = false, className = '', style }) => (
  <div
    className={`oc-card oc-card--${size}${revealed ? ' is-revealed' : ''}${noFlip ? ' oc-card--noflip' : ''} ${className}`}
    style={style}
    role="img"
    aria-label={revealed ? `${tryalName(type)}, shown to the court` : 'Hidden Tryal card'}
  >
    <div className="oc-card__inner">
      <div className="oc-card__side"><TryalBack /></div>
      <div className="oc-card__side oc-card__side--face" aria-hidden="true">
        {revealed && <TryalFace type={type} />}
      </div>
    </div>
    {sealed && revealed && <WaxSeal className="oc-card__seal" stamp size={36} />}
  </div>
);
