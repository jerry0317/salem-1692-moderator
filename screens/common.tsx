import React from 'react';
import { GameState, Player, Card, GamePhase } from '../types';
import { Button } from '../ui';
import type { Phase } from '../ui';
import { clearSession } from '../services/sessionStorage';

/**
 * Props shared by the in-game screens. App.tsx owns all of this state;
 * each screen picks the subset it needs (see SCREENS.md).
 */
export interface ScreenProps {
  gameState: GameState;
  myPlayerId: string;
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

/** Candle burn 0..1 from the day counter (about eight days burns it down). */
export function candleProgress(turnCounter: number): number {
  return Math.max(0, Math.min(1, turnCounter / 8));
}

/** Right side of the running head: dead badge, black cat, my name, Leave. */
export const HeadStatus: React.FC<{ myPlayer?: Player; isSmallGame?: boolean; onLeave: () => void }> = ({
  myPlayer, isSmallGame, onLeave,
}) => (
  <span className="flex items-center gap-2">
    {isSmallGame && <span className="text-xs opacity-80">Small game</span>}
    {myPlayer?.isDead && <span className="text-red-400 font-bold">Dead</span>}
    {myPlayer?.hasBlackCat && <span title="Black Cat" aria-label="You hold the Black Cat">🐈‍⬛</span>}
    {myPlayer?.name && <span className="font-bold">{myPlayer.name}</span>}
    <button onClick={onLeave} className="ml-1 px-2 py-0.5 text-xs rounded border border-current opacity-80" title="Leave Game">
      Leave
    </button>
  </span>
);

/** Recent log lines (newest first). */
export const LogStrip: React.FC<{ gameState: GameState }> = ({ gameState }) => (
  <div className="p-2 max-h-32 overflow-y-auto text-sm border-b border-white/10">
    {gameState.logs.slice().reverse().map(log => (
      <div key={log.id} className="py-0.5">
        <span className="text-xs mr-2 opacity-60">[{new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}]</span>
        {log.message}
      </div>
    ))}
  </div>
);

/** Host phase controls, rendered in the CandleStage action band.
 *  In secret night steps the host can only move on once every connected living player has sealed,
 *  so the host's screen never reveals when the witches (or the Constable) finished. */
export const HostControls: React.FC<{ phase: GamePhase; advancePhase: () => void; waitingFor?: number }> = ({ phase, advancePhase, waitingFor = 0 }) => (
  <>
    {phase === GamePhase.DAY && (
      <Button variant="primary" onClick={advancePhase}>Start Night</Button>
    )}
    {phase !== GamePhase.DAY &&
      phase !== GamePhase.LOBBY &&
      phase !== GamePhase.GAME_OVER &&
      phase !== GamePhase.NIGHT_CONFESSION &&
      phase !== GamePhase.NIGHT_RESOLUTION && (
        <Button variant="primary" onClick={advancePhase} disabled={waitingFor > 0}>
          {waitingFor > 0 ? `Waiting for ${waitingFor} to seal` : 'Next Phase'}
        </Button>
      )}
    {phase === GamePhase.GAME_OVER && (
      <Button variant="primary" onClick={() => { clearSession(); window.location.reload(); }}>New Game</Button>
    )}
  </>
);
