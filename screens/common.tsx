import React, { useState } from 'react';
import { GameState, Player, Card, GamePhase, LogEntry } from '../types';
import { Button, RoomCode, SeatChip, Sheet, StageActions, BandRow } from '../ui';
import type { Phase } from '../ui';
import { clearSession } from '../services/sessionStorage';

/**
 * Props shared by the in-game screens. App.tsx owns all of this state;
 * each screen picks the subset it needs (see SCREENS.md).
 */
export interface ScreenProps {
  gameState: GameState;
  myPlayerId: string;
  /** Me, taken from the same redacted view as `gameState` (never the host's authoritative state). */
  myPlayer?: Player;
  /** My own cards (the only real card faces this device knows). */
  myHand: Card[];
  isHost: boolean;
  /** Legacy light/dark switch (dark for private phases or while the hand is open). */
  isDarkMode: boolean;
  /** Send an action to the host (the host applies its own directly). Clears selections. */
  sendAction: (action: string, data: any) => void;
  /** Host only: phase-guarded, debounced advance. */
  advancePhase: () => void;
  selectedPlayerId: string | null;
  setSelectedPlayerId: (id: string | null) => void;
  selectedCardId: string | null;
  setSelectedCardId: (id: string | null) => void;
}

const NIGHT_PHASES: GamePhase[] = [
  GamePhase.NIGHT_INITIAL_WITCH,
  GamePhase.NIGHT_WITCH_VOTE,
  GamePhase.NIGHT_CONSTABLE,
  GamePhase.NIGHT_CONFESSION,
  GamePhase.NIGHT_RESOLUTION,
  GamePhase.CONSPIRACY,
];

/** Map the game phase to the design system's ground. */
export function stagePhase(phase: GamePhase): Phase {
  if (phase === GamePhase.LOBBY) return 'lobby';
  if (phase === GamePhase.GAME_OVER) return 'end';
  if (NIGHT_PHASES.includes(phase)) return 'night';
  return 'day';
}

/** Candle burn 0..1 from the day counter. Most games last 2-5 days, so five days burns it to a stub. */
export function candleProgress(turnCounter: number): number {
  return Math.max(0, Math.min(1, turnCounter / 5));
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
/** "first", "second", ... (words up to twelfth, then "13th"). */
export function ordinalWord(n: number): string {
  if (n >= 1 && n <= ORDINALS.length) return ORDINALS[n - 1];
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/**
 * Short, in-world running-head title (at most about 18 characters, so it never needs to truncate).
 * The emblem already says night or day; the screen's own kicker names the night step.
 * turnCounter is 0 on the first night and goes up by one each dawn.
 */
export function headTitle(phase: GamePhase, turnCounter: number, winner?: GameState['winner']): string {
  switch (phase) {
    case GamePhase.LOBBY: return 'Before the first day';
    case GamePhase.SETUP: return 'Before the first night';
    case GamePhase.NIGHT_INITIAL_WITCH: return 'The first night';
    case GamePhase.DAY: return `The ${ordinalWord(Math.max(1, turnCounter))} day`;
    case GamePhase.CONSPIRACY: return 'The Conspiracy';
    case GamePhase.NIGHT_WITCH_VOTE:
    case GamePhase.NIGHT_CONSTABLE:
    case GamePhase.NIGHT_CONFESSION:
    case GamePhase.NIGHT_RESOLUTION:
      return `The ${ordinalWord(turnCounter + 1)} night`;
    case GamePhase.GAME_OVER: return winner === 'TOWN_WIN' ? 'Dawn over Salem' : 'The candle is out';
    default: return 'Salem 1692';
  }
}

/**
 * The band's waiting line for players with nothing to press. Derived from the public phase only,
 * so it is identical on every phone whatever the role. Screens that mount their own
 * <StageActions zone="status|screen"> replace it.
 */
export function waitingLine(phase: GamePhase): string | undefined {
  switch (phase) {
    case GamePhase.SETUP: return 'Look at your cards. The host begins the night.';
    case GamePhase.NIGHT_INITIAL_WITCH:
    case GamePhase.NIGHT_WITCH_VOTE:
    case GamePhase.NIGHT_CONSTABLE:
    case GamePhase.NIGHT_CONFESSION:
      return 'Keep your screen close. The town sleeps.';
    case GamePhase.NIGHT_RESOLUTION: return 'Waiting for the host to record the night.';
    case GamePhase.CONSPIRACY: return 'Each takes a card from the left.';
    case GamePhase.DAY: return 'The host will call the night.';
    default: return undefined;
  }
}

/* ---------------- Seat: chip in the running head + Seat sheet (Leave lives here) ---------------- */

export interface SeatMenuProps {
  me: Player;
  /** 1-based seat and the table size (ghosts included). */
  seat?: number;
  seats?: number;
  isHost: boolean;
  isSmallGame?: boolean;
  /** Ghost count for the small-game line. */
  ghosts?: number;
  roomId?: string;
  onLeave: () => void;
  /** Host only, mid-game: offline seats, and whether each is reopened for a JOIN under its name. */
  offlineSeats?: { id: string; name: string; reopened: boolean }[];
  onToggleReopen?: (seatId: string) => void;
}

/** Name chip (≥44px) that opens the Seat sheet: seat, room code for rejoining, and Leave behind a confirm. */
export const SeatMenu: React.FC<SeatMenuProps> = ({ me, seat, seats, isHost, isSmallGame, ghosts = 0, roomId, onLeave, offlineSeats = [], onToggleReopen }) => {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const close = () => { setOpen(false); setConfirming(false); };
  const realPlayers = (seats ?? 0) - ghosts;
  return (
    <>
      <SeatChip name={me.name} dead={me.isDead} host={isHost} onClick={() => setOpen(true)} />
      <Sheet
        open={open}
        kicker={confirming ? undefined : 'Your seat'}
        title={confirming ? (isHost ? 'Close the room?' : 'Leave the game?') : me.name}
        onDismiss={close}
        initialFocus={confirming ? 'first-action' : 'panel'}
        actions={confirming ? (
          <>
            <Button variant="danger" onClick={onLeave}>{isHost ? 'Close the room for everyone' : 'Leave and give up my seat'}</Button>
            <Button variant="quiet" onClick={() => setConfirming(false)}>Stay</Button>
          </>
        ) : (
          <>
            <Button variant="quiet" onClick={close}>Done</Button>
            <Button variant="danger" onClick={() => setConfirming(true)}>{isHost ? 'Close the room' : 'Leave the game'}</Button>
          </>
        )}
      >
        {confirming ? (
          <p className="oc-sheet__warn">
            {isHost
              ? "Close the room. Everyone’s game ends, and this phone’s record of it is lost."
              : 'You cannot rejoin this seat. Your cards leave the table with you.'}
          </p>
        ) : (
          <>
            <ul className="oc-seatinfo">
              {seat && seats ? <li>Seat <b>{seat} of {seats}</b></li> : null}
              <li>Playing as <b>{isHost ? 'Host' : 'Player'}</b></li>
              {me.isDead && <li>Standing <b>Dead</b></li>}
              {isSmallGame && ghosts > 0 && (
                <li>Table <b>Small game: {realPlayers} players and {ghosts} {ghosts === 1 ? 'ghost' : 'ghosts'}</b></li>
              )}
            </ul>
            {isHost && onToggleReopen && offlineSeats.length > 0 && (
              <div className="oc-reseat">
                <p className="oc-reseat__lead">Offline seats</p>
                {offlineSeats.map(s => (
                  <div key={s.id} className="oc-reseat__row">
                    <span className="oc-reseat__txt">
                      <b>{s.name}</b>
                      <span>{s.reopened
                        ? `Open: they join with this room code and the name “${s.name}”.`
                        : 'Left, or lost their phone’s seat.'}</span>
                    </span>
                    <Button variant="quiet" small onClick={() => onToggleReopen(s.id)}>
                      {s.reopened ? 'Close seat' : 'Let back in'}
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {roomId && (
              <div className="oc-seatcode">
                <RoomCode code={roomId} size="sm" />
                <span>Room code, for anyone rejoining.</span>
              </div>
            )}
          </>
        )}
      </Sheet>
    </>
  );
};

/* ---------------- The clerk's record (replaces the log strip) ---------------- */

const NOISE = /\b(dis|re)connected\.$/;
/** Display copy for older engine lines that still carry enum names. */
export function recordText(message: string): string {
  return message
    .replace(/revealed (NOT_A_WITCH|WITCH|CONSTABLE)!/g, (_m, t: string) =>
      t === 'NOT_A_WITCH' ? 'turned over a Not a Witch card.' : t === 'WITCH' ? 'turned over a Witch card!' : 'turned over the Constable card.')
    .replace(/\bNOT[ _]A[ _]WITCH\b/g, 'Not a Witch')
    .replace(/\bWITCH\b/g, 'Witch')
    .replace(/\bCONSTABLE\b/g, 'Constable');
}
/** Entries worth reading, newest first: no connection noise, sorted by time (never trust array order). */
export function recordEntries(logs: LogEntry[]): LogEntry[] {
  return logs
    .filter(l => !NOISE.test(l.message))
    .map((l, i) => ({ l, i }))
    .sort((a, b) => (b.l.timestamp - a.l.timestamp) || (b.i - a.i))
    .map(({ l }) => l);
}

const Quill: React.FC = () => (
  <svg className="oc-rec__quill" viewBox="0 0 18 18" aria-hidden="true">
    <path d="M16 2 C10 3 6 7 4 13 L3 16 L6 14 C11 12 14 8 16 2Z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M4 13 L10 7" stroke="currentColor" strokeWidth="1" strokeLinecap="round" />
  </svg>
);

/**
 * One ruled line at the top of the scroll region: the newest entry, in Fell. It scrolls away with
 * the content (never sticky, never an inner scroller). Tapping it opens the full record in a Sheet.
 */
export const RecordLine: React.FC<{ logs: LogEntry[] }> = ({ logs }) => {
  const [open, setOpen] = useState(false);
  const entries = recordEntries(logs);
  if (!entries.length) return null;
  const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return (
    <>
      <button type="button" className="oc-rec" onClick={() => setOpen(true)} aria-haspopup="dialog"
        aria-label={`The record, ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}. Latest: ${recordText(entries[0].message)}`}>
        <Quill />
        <span className="oc-rec__line">{recordText(entries[0].message)}</span>
        <span className="oc-rec__more">The record · {entries.length}</span>
      </button>
      <Sheet
        open={open}
        kicker="Newest first"
        title="The clerk’s record"
        onDismiss={() => setOpen(false)}
        actions={<Button variant="quiet" onClick={() => setOpen(false)}>Close the record</Button>}
      >
        <ol className="oc-rec-list">
          <li>
            <ol>
              {entries.map(l => (
                <li key={l.id}><span>{recordText(l.message)}</span><time dateTime={new Date(l.timestamp).toISOString()}>{time(l.timestamp)}</time></li>
              ))}
            </ol>
          </li>
        </ol>
      </Sheet>
    </>
  );
};

/* ---------------- Host controls (band, host zone) ---------------- */

/**
 * The host's phase control label, by destination, in sentence case. It depends on the public phase
 * only, never on hidden state: the witch step says "End the witching hour", not "Wake the Constable",
 * because whether a living Constable exists is secret.
 */
export function hostAdvanceLabel(phase: GamePhase): string | null {
  switch (phase) {
    case GamePhase.SETUP: return 'Begin the first night';
    case GamePhase.NIGHT_INITIAL_WITCH: return 'Begin the first day';
    case GamePhase.NIGHT_WITCH_VOTE: return 'End the witching hour';
    case GamePhase.NIGHT_CONSTABLE: return 'Call for confessions';
    case GamePhase.CONSPIRACY: return 'Finish the Conspiracy';
    case GamePhase.GAME_OVER: return 'Play again';
    // LOBBY, DAY, NIGHT_CONFESSION, NIGHT_RESOLUTION: the screen owns the control. Day mounts
    // [Conspiracy][Start the night] itself, because Start the night asks first while an accusation is open.
    default: return null;
  }
}

/**
 * Host phase controls, mounted into the band's host zone.
 * In secret night steps the host can only move on once every connected living player has sealed,
 * so the host's screen never reveals when the witches (or the Constable) finished.
 * Finishing the Conspiracy asks first, in a Sheet (never window.confirm: it blocks PeerJS on the host).
 */
export const HostControls: React.FC<{ phase: GamePhase; advancePhase: () => void; waitingFor?: number; secondary?: React.ReactNode }> = ({
  phase, advancePhase, waitingFor = 0, secondary,
}) => {
  const [confirmFinish, setConfirmFinish] = useState(false);
  const label = hostAdvanceLabel(phase);
  if (!label) return secondary ? <StageActions zone="host">{secondary}</StageActions> : null;

  let button: React.ReactNode;
  if (phase === GamePhase.GAME_OVER) {
    button = <Button variant="primary" data-advance="" onClick={() => { clearSession(); window.location.reload(); }}>{label}</Button>;
  } else if (phase === GamePhase.CONSPIRACY) {
    button = <Button variant="primary" data-advance="" onClick={() => setConfirmFinish(true)}>{label}</Button>;
  } else {
    const waiting = waitingFor > 0;
    button = (
      <Button variant="primary" data-advance="" onClick={advancePhase} disabled={waiting}>
        {waiting ? `Waiting for ${waitingFor} to seal` : label}
      </Button>
    );
  }

  return (
    <>
      <StageActions zone="host">
        {secondary ? <BandRow>{secondary}{button}</BandRow> : button}
      </StageActions>
      <Sheet
        open={confirmFinish}
        title="Finish the Conspiracy now?"
        onDismiss={() => setConfirmFinish(false)}
        initialFocus="first-action"
        actions={(
          <>
            <Button variant="night-outline" onClick={() => { setConfirmFinish(false); advancePhase(); }}>Finish the Conspiracy</Button>
            <Button variant="quiet" onClick={() => setConfirmFinish(false)}>Keep waiting</Button>
          </>
        )}
      >
        <p>Anyone who has not taken a card yet gets one at random.</p>
      </Sheet>
    </>
  );
};
