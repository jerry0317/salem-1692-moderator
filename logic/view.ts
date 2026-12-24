/**
 * Per-player redacted view of the host's authoritative state (secrecy, R2.3 / R2.7 / R7.2 / R7.6).
 * The host sends each client only what that player may know, and the host's own screen renders
 * the same view for the host's seat (screenView below). Every player receives:
 *  - their own cards in full; everyone else's unrevealed cards with type null. Card ids are opaque
 *    random labels (logic/random.ts) and are replaced on every shuffle, so they carry nothing.
 *  - witch-team flags only as a witch-team member (and only their own flag otherwise)
 *  - the coven's votes and the night target only as a LIVING witch-team member during the night,
 *    and the target at Night Resolution (public, R7.7). A dead Witch is out of the game.
 *  - the Gavel only as the current Constable until it is placed in view at the Confession step (R7.6)
 *  - the Black Cat from Day on only. During the first night it is hidden from every phone, Witches
 *    included: a cat that appears on some phones and not others, or at the moment the coven agrees,
 *    is a tell. The coven sees its agreement in witchVotes instead.
 *  - who has sealed: only their own seal. The host's seat (which runs the "everyone has sealed"
 *    gate) gets the set of living, connected players who have sealed, in seat order, never the
 *    order of sealing.
 *  - fake-vote tallies only at Game Over; others' conspiracy card picks never
 *  - nobody's PeerJS connection id (players[].peerId is blanked), no rejoin tokens and nobody's
 *    decoy pick (fakeSeals)
 */

import { CardType, GamePhase, GameState, Player } from '../types';
import { holdsActiveConstable } from './rules';

export function redactStateFor(state: GameState, viewerId: string): GameState {
  const viewer = state.players.find(p => p.id === viewerId);
  const viewerIsWitch = !!viewer?.hasRevealedWitch;
  const over = state.phase === GamePhase.GAME_OVER;
  /** Takes part in the coven's choice: a living witch-team member (everything is open at Game Over). */
  const inCoven = viewerIsWitch && (!viewer!.isDead || over);
  const viewerIsConstable = holdsActiveConstable(viewer);
  const resolution = state.phase === GamePhase.NIGHT_RESOLUTION;
  const catHidden = state.phase === GamePhase.NIGHT_INITIAL_WITCH || state.phase === GamePhase.SETUP;

  const players = state.players.map(p => {
    const own = p.id === viewerId;
    return {
      ...p,
      peerId: '',
      hasRevealedWitch: own || viewerIsWitch || over ? p.hasRevealedWitch : false,
      hasBlackCat: catHidden ? false : p.hasBlackCat,
      cards: p.cards.map(c => (own || c.isRevealed || over)
        ? { ...c }
        : { ...c, type: null as unknown as CardType }),
    };
  });

  const sealed = new Set(state.nightConfirmations);
  const nightConfirmations = viewer?.isHost
    ? state.players.filter(p => sealed.has(p.id) && !p.isDead && !p.isGhost && !p.isDisconnected).map(p => p.id)
    : sealed.has(viewerId) ? [viewerId] : [];

  const view: GameState = {
    ...state,
    players,
    witchVotes: inCoven ? state.witchVotes : [],
    nightKillTargetId: resolution || over || (inCoven && state.phase !== GamePhase.DAY) ? state.nightKillTargetId : null,
    constableGuardId: resolution || over || viewerIsConstable || state.phase === GamePhase.NIGHT_CONFESSION ? state.constableGuardId : null,
    nightConfirmations,
    fakeVotes: over ? state.fakeVotes : {},
    // Who has picked, in seat order (never picking order), and only your own card.
    conspiracySelections: state.players
      .map(p => state.conspiracySelections.find(sel => sel.playerId === p.id))
      .filter((sel): sel is NonNullable<typeof sel> => !!sel)
      .map(sel => sel.playerId === viewerId ? { ...sel } : { playerId: sel.playerId, selectedCardId: '' }),
  };
  delete view.playerTokens;
  delete view.reopenedSeats;
  delete view.fakeSeals;
  return view;
}

/**
 * What a phone renders. Clients already hold their redacted view; the host holds the full state,
 * so the host's screen is built from the host seat's redacted view. `myPlayer` always comes from
 * that view, never from the full state (the head, the hand and every screen read it).
 */
export function screenView(state: GameState, myPlayerId: string, isHost: boolean): { viewState: GameState; myPlayer: Player | undefined } {
  const viewState = isHost ? redactStateFor(state, myPlayerId) : state;
  return { viewState, myPlayer: viewState.players.find(p => p.id === myPlayerId) };
}
