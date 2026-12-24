/**
 * Host-side helpers for seat ownership and private answers.
 */

import { Card, GamePhase, GameState } from '../types';

/** Random secret issued to each player in WELCOME; required to reclaim the seat later. */
export const makeToken = (): string => {
  try {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  }
};

/**
 * 2-3p "look at a ghost's Tryal" (R12.2): a random face-down card of a living ghost, for a living
 * real player during the Day. Returns null if not allowed. The answer goes only to the asker.
 */
export const peekGhostCard = (state: GameState, viewerId: string, ghostId: string): Card | null => {
  if (!state.isSmallGameMode || state.phase !== GamePhase.DAY) return null;
  const viewer = state.players.find(p => p.id === viewerId && !p.isGhost && !p.isDead);
  const ghost = state.players.find(p => p.id === ghostId && p.isGhost && !p.isDead);
  if (!viewer || !ghost) return null;
  const hidden = ghost.cards.filter(c => !c.isRevealed);
  if (hidden.length === 0) return null;
  return { ...hidden[Math.floor(Math.random() * hidden.length)] };
};
