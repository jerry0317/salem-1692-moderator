import React from 'react';
import { PinArt } from './art';

export type RowTone = 'accused' | 'accusing' | 'offline' | 'plain';

export interface NameRollRow {
  id: string;
  name: string;
  /** Plain status word(s): "accusing", "accused, waiting", "offline", "hanged, day 1"... */
  status?: React.ReactNode;
  tone?: RowTone;
  dead?: boolean;
  you?: boolean;
  /** e.g. <RolePips/> */
  pips?: React.ReactNode;
  /** Right-hand slot: a small action button, a cat token... */
  trailing?: React.ReactNode;
  disabled?: boolean;
}

export interface NameRollProps {
  rows: NameRollRow[];
  /** 1, 2, or 'auto' (2 columns once there are more than 8 rows). */
  columns?: 1 | 2 | 'auto';
  /** Makes rows real buttons with aria-pressed. */
  onSelect?: (id: string) => void;
  selectedId?: string | null;
  /** Show the empty ring / pin selection mark (night picks). */
  showMark?: boolean;
  className?: string;
  'aria-label'?: string;
}

/** Ruled list of names. Dead rows get a † and a status word, never a strike-through. */
export const NameRoll: React.FC<NameRollProps> = ({ rows, columns, onSelect, selectedId, showMark = false, className = '', ...aria }) => {
  const c = columns ?? 1;
  const cols = c === 'auto' ? (rows.length > 8 ? 2 : 1) : c;
  return (
    <ul className={`oc-roll${cols === 2 ? ' oc-roll--2' : ''} ${className}`} aria-label={aria['aria-label']}>
      {rows.map((r) => {
        const selected = selectedId === r.id;
        const body = (
          <>
            {selected && showMark && <span className="oc-roll__thread" aria-hidden="true" />}
            <span className="oc-roll__who">
              <span className="oc-roll__name">
                {r.dead && <span className="oc-roll__dagger" aria-label="dead">†</span>}
                <span className="oc-roll__nm">{r.name}</span>
                {r.you && <span className="oc-roll__you">you</span>}
              </span>
              {r.status && <span className={`oc-roll__status oc-roll__status--${r.tone ?? 'plain'}`}>{r.status}</span>}
            </span>
            {(r.pips || r.trailing || showMark) && (
              <span className="oc-roll__trail">
                {r.pips}
                {r.trailing}
                {showMark && <span className="oc-roll__mark" aria-hidden="true">{selected && <PinArt width={26} height={26} />}</span>}
              </span>
            )}
          </>
        );
        const cls = `oc-roll__row${r.dead ? ' is-dead' : ''}`;
        return (
          <li key={r.id}>
            {onSelect ? (
              <button type="button" className={cls} aria-pressed={selected} disabled={r.disabled} onClick={() => onSelect(r.id)}>{body}</button>
            ) : (
              <div className={cls}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
};
