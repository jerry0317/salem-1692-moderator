/**
 * Per-player redacted view of the host's authoritative state (secrecy, R2.3 / R7.2 / R7.6).
 * The host sends each client only what that player may know:
 *  - their own cards in full; everyone else's unrevealed cards masked (type null, id re-keyed per view)
 *  - witch-team flags and witch votes only to witch-team members (and only their own flag otherwise)
 *  - the night target only to witches during the night, and to everyone at Night Resolution
 *  - the Gavel only to the current Constable until it is placed in view at the Confession step (R7.6)
 *  - fake-vote tallies only at Game Over; others' conspiracy card picks never
 *  - the Black Cat only to witches until the first night ends
 *  - host-only secrets (rejoin tokens) never
 */

import { CardType, GamePhase, GameState } from '../types';
import { holdsActiveConstable } from './rules';

export function redactStateFor(state: GameState, viewerId: string): GameState {
  const viewer = state.players.find(p => p.id === viewerId);
  const viewerIsWitch = !!viewer?.hasRevealedWitch;
  const viewerIsConstable = holdsActiveConstable(viewer);
  const resolution = state.phase === GamePhase.NIGHT_RESOLUTION;
  const over = state.phase === GamePhase.GAME_OVER;

  const players = state.players.map(p => {
    const own = p.id === viewerId;
    return {
      ...p,
      hasRevealedWitch: own || viewerIsWitch || over ? p.hasRevealedWitch : false,
      // The Black Cat is placed in secret on the first night: only the coven sees it before Day (R5).
      hasBlackCat: state.phase === GamePhase.NIGHT_INITIAL_WITCH && !viewerIsWitch ? false : p.hasBlackCat,
      cards: p.cards.map((c, i) => (own || c.isRevealed || over)
        ? { ...c }
        // Hidden cards keep a stable-for-now id so the viewer can still pick one (Conspiracy, accusation)
        // but carry no type. Ids are re-keyed on every shuffle by the engine.
        : { ...c, type: null as unknown as CardType }),
    };
  });

  const view: GameState = {
    ...state,
    players,
    witchVotes: viewerIsWitch ? state.witchVotes : [],
    nightKillTargetId: resolution || over || (viewerIsWitch && state.phase !== GamePhase.DAY) ? state.nightKillTargetId : null,
    constableGuardId: resolution || over || viewerIsConstable || state.phase === GamePhase.NIGHT_CONFESSION ? state.constableGuardId : null,
    fakeVotes: over ? state.fakeVotes : {},
    conspiracySelections: state.conspiracySelections.map(sel =>
      sel.playerId === viewerId ? sel : { playerId: sel.playerId, selectedCardId: '' }),
  };
  delete view.playerTokens;
  return view;
}
