/**
 * Shared pure rule helpers used by actionHandlers and phaseTransitions.
 * Rule ids (R5.4 etc.) refer to the project's rules reference.
 */

import { Card, CardType, GamePhase, GameState, LogEntry, Player, WitchVote } from '../types';
import { checkWinCondition, shuffle } from '../utils/gameLogic';

export const createLog = (message: string): LogEntry => ({
  id: Date.now().toString() + Math.random().toString(36).substring(2, 7),
  message,
  timestamp: Date.now(),
});

const newCardId = () => Math.random().toString(36).substring(2, 9);

/** Deep-enough copy so handlers can mutate players/cards without touching the previous state. */
export const cloneState = (state: GameState): GameState => ({
  ...state,
  players: state.players.map(p => ({ ...p, cards: p.cards.map(c => ({ ...c })) })),
  logs: [...state.logs],
  witchVotes: [...state.witchVotes],
  conspiracySelections: [...state.conspiracySelections],
  nightConfirmations: [...state.nightConfirmations],
});

export const hiddenCards = (p: Player): Card[] => p.cards.filter(c => !c.isRevealed);

/** Shuffle a player's hidden cards and give them fresh ids so they cannot be tracked (Law 4 / R8.3). */
export const reshuffleHidden = (p: Player): Card[] => {
  const hidden = shuffle(hiddenCards(p)).map(c => ({ ...c, id: newCardId() }));
  return [...hidden, ...p.cards.filter(c => c.isRevealed)];
};

export const isWitchTeam = (p: Player | undefined): boolean => !!p?.hasRevealedWitch;

/** Current Constable = whoever holds the unrevealed Constable card (R7.5, R8.4). */
export const holdsActiveConstable = (p: Player | undefined): boolean =>
  !!p && !p.isDead && p.cards.some(c => c.type === CardType.CONSTABLE && !c.isRevealed);

/** Left neighbour = previous living entity in seat (array) order, wrapping (R8.5). */
export const getLeftNeighborId = (players: Player[], playerId: string): string | null => {
  const alive = players.filter(p => !p.isDead);
  const index = alive.findIndex(p => p.id === playerId);
  if (index === -1 || alive.length < 2) return null;
  const leftIndex = index === 0 ? alive.length - 1 : index - 1;
  return alive[leftIndex]?.id || null;
};

/**
 * 2-3p frame (R12.7): the entity on the target's left chooses which 2 Tryals are revealed.
 * Ghosts cannot choose, so keep walking left to the nearest living real player
 * (never the target themselves). Falls back to the host, then any real player.
 */
export const getFrameChooserId = (players: Player[], targetId: string): string | null => {
  const alive = players.filter(p => !p.isDead);
  const index = alive.findIndex(p => p.id === targetId);
  if (index !== -1) {
    for (let step = 1; step < alive.length; step++) {
      const cand = alive[(index - step + alive.length * 2) % alive.length];
      if (!cand.isGhost && cand.id !== targetId) return cand.id;
    }
  }
  const host = players.find(p => p.isHost && !p.isGhost);
  if (host) return host.id;
  return players.find(p => !p.isGhost)?.id || null;
};

/** Number of cards a 2-3p frame reveals: 2, or fewer if fewer remain hidden. */
export const frameRevealCount = (p: Player): number => Math.min(2, hiddenCards(p).length);

/**
 * Agreed target of the witch votes: every cast vote must name the same target (R7.4 app guidance:
 * require agreement). Returns null when nobody voted or votes disagree.
 */
export const witchConsensusTarget = (votes: WitchVote[]): string | null => {
  if (votes.length === 0) return null;
  const t = votes[0].targetId;
  return votes.every(v => v.targetId === t) ? t : null;
};

/** Elimination side-effects (R9.2): reveal every Tryal, discard the Black Cat. */
export const eliminate = (state: GameState, player: Player) => {
  player.isDead = true;
  player.cards = player.cards.map(c => ({ ...c, isRevealed: true }));
  player.hasBlackCat = false;
  player.immune = false;
  if (state.pendingAccusation &&
      (state.pendingAccusation.accuserId === player.id || state.pendingAccusation.targetId === player.id)) {
    state.pendingAccusation = null;
  }
};

/**
 * Reveal one card and apply R5.4 / R9.1. Mutates `state` (which must be a clone).
 * Returns true if the player was eliminated.
 */
export const revealCard = (state: GameState, player: Player, card: Card): boolean => {
  card.isRevealed = true;
  if (card.type === CardType.WITCH && !state.isSmallGameMode) {
    const anotherHiddenWitch = player.cards.some(c => c.type === CardType.WITCH && !c.isRevealed);
    if (anotherHiddenWitch) {
      // Current rules: holder announces another Witch card and play continues (R5.4, R10.3).
      state.logs.push(createLog(`${player.name} holds at least one more Witch card and stays in the game.`));
      return false;
    }
    eliminate(state, player);
    return true;
  }
  if (card.type === CardType.WITCH && state.isSmallGameMode) {
    // 2-3p: revealing the only Witch card wins for the Town (R12.8); win check handles it.
    return false;
  }
  if (player.cards.every(c => c.isRevealed)) {
    eliminate(state, player);
    return true;
  }
  return false;
};

/**
 * Run the win check and, if the game is over, set phase/winner. Only meaningful once cards are dealt
 * and never in LOBBY (fixes the lobby "Town Win" bug).
 */
export const applyWinCheck = (state: GameState): GameState => {
  if (state.phase === GamePhase.LOBBY || state.phase === GamePhase.GAME_OVER) return state;
  if (state.players.every(p => p.cards.length === 0)) return state;
  const win = checkWinCondition(state.players, state.isSmallGameMode);
  if (!win) return state;
  state.logs.push(createLog(`${win === 'TOWN_WIN' ? 'Town' : 'Witches'} Win!`));
  state.phase = GamePhase.GAME_OVER;
  state.winner = win;
  state.pendingAccusation = null;
  state.nightDamageSelection = null;
  return state;
};

/** Clear the per-night fields when a night ends. */
export const clearNight = (state: GameState) => {
  state.nightKillTargetId = null;
  state.constableGuardId = null;
  state.witchVotes = [];
  state.nightDamageSelection = null;
  state.nightConfirmations = [];
  state.players.forEach(p => { p.immune = false; });
};

/** Players who must pick in Conspiracy: alive, real, and their left neighbour has a hidden card. */
export const conspiracyPickers = (state: GameState): Player[] =>
  state.players.filter(p => {
    if (p.isDead || p.isGhost) return false;
    const leftId = getLeftNeighborId(state.players, p.id);
    const left = state.players.find(q => q.id === leftId);
    return !!left && left.id !== p.id && hiddenCards(left).length > 0;
  });

/**
 * Finish Conspiracy (R8.2-R8.4). Missing picks (ghosts, disconnected players, host force) are
 * random hidden cards from the left neighbour. Mutates the clone and returns it.
 */
export const completeConspiracy = (state: GameState): GameState => {
  const alive = state.players.filter(p => !p.isDead);
  const selections = [...state.conspiracySelections];

  for (const p of alive) {
    const leftId = getLeftNeighborId(state.players, p.id);
    const left = state.players.find(q => q.id === leftId);
    if (!left || left.id === p.id) continue;
    const pool = hiddenCards(left);
    const existing = selections.find(s => s.playerId === p.id);
    if (existing && pool.some(c => c.id === existing.selectedCardId)) continue;
    if (existing) selections.splice(selections.indexOf(existing), 1);
    if (pool.length > 0) {
      selections.push({ playerId: p.id, selectedCardId: pool[Math.floor(Math.random() * pool.length)].id });
    }
  }

  const transfers: { from: string; to: string; cardId: string }[] = [];
  for (const sel of selections) {
    const leftId = getLeftNeighborId(state.players, sel.playerId);
    if (leftId) transfers.push({ from: leftId, to: sel.playerId, cardId: sel.selectedCardId });
  }

  const cards = new Map<string, Card[]>();
  state.players.forEach(p => cards.set(p.id, p.cards.map(c => ({ ...c }))));
  const townBefore = new Set(state.players.filter(p => !p.isDead && !p.hasRevealedWitch).map(p => p.id));
  const converted: string[] = [];

  // All picks happen "at the same moment": take every card out first, then hand them over.
  const moving: { to: string; card: Card }[] = [];
  for (const t of transfers) {
    const from = cards.get(t.from)!;
    const idx = from.findIndex(c => c.id === t.cardId && !c.isRevealed);
    if (idx !== -1) moving.push({ to: t.to, card: from.splice(idx, 1)[0] });
  }
  for (const m of moving) {
    cards.get(m.to)!.push(m.card);
    if (m.card.type === CardType.WITCH) converted.push(m.to);
  }

  state.players = state.players.map(p => {
    const next = { ...p, cards: cards.get(p.id) || p.cards, hasRevealedWitch: p.hasRevealedWitch || converted.includes(p.id) };
    return { ...next, cards: reshuffleHidden(next) };
  });

  state.logs.push(createLog('Conspiracy complete! Cards have been passed.'));
  state.phase = GamePhase.DAY;
  state.conspiracySelections = [];

  // R10.2 / R12.8 (current): if the last Townsperson was just converted, Witches win and the convert loses.
  const newlyConverted = converted.filter(id => townBefore.has(id));
  applyWinCheck(state);
  if ((state.phase as GamePhase) === GamePhase.GAME_OVER && state.winner === 'WITCH_WIN' && newlyConverted.length > 0) {
    const townLeft = state.players.filter(p => !p.isDead && !p.hasRevealedWitch && (!state.isSmallGameMode || !p.isGhost));
    if (townLeft.length === 0) state.losers = newlyConverted;
  }
  return state;
};
