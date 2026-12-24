/**
 * Phase transition logic. Pure functions: take the current state, return the next one.
 * Every host-driven transition takes the phase the host saw when clicking (`expectedPhase`);
 * if the state has moved on (double click, stale button) the call is a no-op.
 */

import { GameState, GamePhase, CardType } from '../types';
import { getRandomMessage, NIGHT_KILL_MESSAGES } from '../constants';
import {
  cloneState, createLog, applyWinCheck, clearNight, eliminate, revealCard, hiddenCards,
  getFrameChooserId, frameRevealCount, completeConspiracy, holdsActiveConstable, numberWord, listCards,
} from './rules';
import { pickRandom, secureShuffle } from './random';

export { getLeftNeighborId, getFrameChooserId } from './rules';

/** In 2-3p, true when every living Witch-team entity is a ghost (the "ghost Witch" picks at random, R12.5). */
const onlyGhostWitches = (s: GameState): boolean => {
  const witches = s.players.filter(p => p.hasRevealedWitch && !p.isDead);
  return !!s.isSmallGameMode && witches.length > 0 && witches.every(p => p.isGhost);
};

export function advancePhase(state: GameState, expectedPhase?: GamePhase): GameState {
  if (expectedPhase && state.phase !== expectedPhase) return state;
  const s = cloneState(state);

  switch (state.phase) {
    case GamePhase.SETUP: {
      s.phase = GamePhase.NIGHT_INITIAL_WITCH;
      s.nightConfirmations = [];
      s.witchVotes = [];
      if (onlyGhostWitches(s)) {
        // Random over every seat, ghosts included, so the result does not leak who the Witch is.
        const target = pickRandom(s.players.filter(p => !p.isDead));
        s.players.forEach(p => { p.hasBlackCat = p.id === target?.id; });
      }
      return s;
    }
    case GamePhase.NIGHT_INITIAL_WITCH: {
      // R2.7: the Black Cat must be placed at Dawn. The host may move on once everyone has sealed
      // even if the coven never agreed (waiting for agreement would show the host when the coven
      // agrees). House rule (R7.4): with no agreed holder, the cat goes to one of the names the
      // Witches sealed, by lot; with no Witch vote at all (offline coven, host override), to any
      // living seat by lot. Nothing is logged, so the table cannot tell a lot from an agreement.
      if (!s.players.some(p => p.hasBlackCat && !p.isDead)) {
        const living = s.players.filter(p => !p.isDead);
        const sealedNames = Array.from(new Set(s.witchVotes.map(v => v.targetId)))
          .filter(id => living.some(p => p.id === id));
        const holder = pickRandom(sealedNames.length > 0 ? sealedNames : living.map(p => p.id));
        s.players.forEach(p => { p.hasBlackCat = p.id === holder; });
      }
      s.phase = GamePhase.DAY;
      s.turnCounter++;
      s.witchVotes = [];
      s.nightConfirmations = [];
      return s;
    }
    case GamePhase.DAY:
      s.phase = GamePhase.NIGHT_WITCH_VOTE;
      s.pendingAccusation = null; // an accusation never carries into the Night
      s.nightConfirmations = [];
      s.witchVotes = [];
      s.nightKillTargetId = null;
      s.constableGuardId = null;
      if (onlyGhostWitches(s)) {
        s.nightKillTargetId = pickRandom(s.players.filter(p => !p.isDead))?.id || null;
      }
      return s;
    case GamePhase.NIGHT_WITCH_VOTE: {
      s.nightConfirmations = [];
      if (s.players.some(holdsActiveConstable)) {
        s.phase = GamePhase.NIGHT_CONSTABLE;
      } else {
        s.phase = GamePhase.NIGHT_CONFESSION;
        s.logs.push(createLog('No Constable to protect tonight.'));
      }
      return s;
    }
    case GamePhase.NIGHT_CONSTABLE: {
      s.phase = GamePhase.NIGHT_CONFESSION;
      s.nightConfirmations = [];
      const constable = s.players.find(holdsActiveConstable);
      if (!s.constableGuardId && constable?.isGhost) s.constableGuardId = 'SKIP';
      return s;
    }
    case GamePhase.NIGHT_CONFESSION:
      s.phase = GamePhase.NIGHT_RESOLUTION;
      s.logs.push(createLog('The time for confession is over.'));
      return s;
    case GamePhase.NIGHT_RESOLUTION: {
      // Host escape hatch: a pending 2-3p frame is resolved with random cards.
      const sel = state.nightDamageSelection;
      const target = state.players.find(p => p.id === sel?.targetId);
      if (!sel || !target) return state;
      const pool = secureShuffle(hiddenCards(target));
      return applyNightDamage(state, pool.slice(0, frameRevealCount(target)).map(c => c.id));
    }
    case GamePhase.CONSPIRACY:
      // Host force-finish: anyone who has not picked gets a random card.
      return completeConspiracy(s);
    default:
      return state;
  }
}

/** True when the night target is protected (Gavel or confession, R7.7). */
export const isTargetProtected = (state: GameState): boolean => {
  const target = state.players.find(p => p.id === state.nightKillTargetId);
  return !!target && (target.immune || state.constableGuardId === target.id);
};

/**
 * Resolve the night. `targetDies` is the host's call; protection (Gavel / confession) always wins.
 * In 2-3p mode a hit sets up a frame (2 Tryals revealed, chosen by the player on the left, R12.7).
 */
export function resolveNight(state: GameState, targetDies: boolean): GameState {
  if (state.phase !== GamePhase.NIGHT_RESOLUTION || state.nightDamageSelection) return state;
  const s = cloneState(state);
  const target = s.players.find(p => p.id === s.nightKillTargetId && !p.isDead);
  const dies = targetDies && !!target && !isTargetProtected(s);
  // The target already died tonight (confessed their last card or a Witch, R7.6): nobody else dies.
  const goneTarget = s.players.find(p => p.id === s.nightKillTargetId && p.isDead);

  if (s.isSmallGameMode && dies && target) {
    if (hiddenCards(target).length <= 2) {
      // Choice would not matter: reveal what is left.
      return applyNightDamage(state, hiddenCards(target).map(c => c.id));
    }
    const chooserId = getFrameChooserId(s.players, target.id);
    if (chooserId) {
      const chooser = s.players.find(p => p.id === chooserId);
      s.logs.push(createLog(`${target.name} is framed in the night. ${chooser?.name || 'Someone'} chooses which two of their cards are turned.`));
      s.nightDamageSelection = { targetId: target.id, chooserId, pendingReveal: true };
      return s;
    }
  }

  if (dies && target) {
    eliminate(s, target, 'night');
    s.logs.push(createLog(getRandomMessage(NIGHT_KILL_MESSAGES, target.name)));
  } else if (goneTarget) {
    s.logs.push(createLog(`The witches came for ${goneTarget.name}, who had already confessed and gone. No one else dies tonight.`));
  } else if (!s.nightKillTargetId) {
    s.logs.push(createLog('The witches chose no one. The night passes.'));
  } else {
    s.logs.push(createLog(`The witches came for ${target?.name || 'someone'}, who lives to see the morning.`));
  }

  clearNight(s);
  s.phase = GamePhase.DAY;
  s.turnCounter++;
  return applyWinCheck(s);
}

/**
 * 2-3p frame: reveal the chosen Tryals. Requires exactly min(2, hidden) distinct hidden cards
 * of the target; anything else is rejected (returns the input state).
 */
export function applyNightDamage(state: GameState, selectedCardIds: string[]): GameState {
  if (state.phase !== GamePhase.NIGHT_RESOLUTION) return state;
  const s = cloneState(state);
  const targetId = state.nightDamageSelection?.targetId || state.nightKillTargetId;
  const target = s.players.find(p => p.id === targetId && !p.isDead);
  if (!target) return state;
  const ids = Array.from(new Set(selectedCardIds));
  const need = frameRevealCount(target);
  const cards = ids.map(id => target.cards.find(c => c.id === id && !c.isRevealed));
  if (ids.length !== need || cards.some(c => !c)) return state;

  let died = false;
  for (const c of cards) {
    if (c!.isRevealed) continue;
    died = revealCard(s, target, c!, 'night') || died;
  }
  const types = cards.map(c => c!.type as CardType);
  const turned = need === 1 ? `a card: ${listCards(types)}` : `${numberWord(need)} cards: ${listCards(types)}`;
  s.logs.push(createLog(died
    ? `${target.name} was framed in the night and turns ${turned}. Every card is face up, and ${target.name} is gone.`
    : `${target.name} was framed in the night and turns ${turned}.`));

  clearNight(s);
  s.phase = GamePhase.DAY;
  s.turnCounter++;
  return applyWinCheck(s);
}
