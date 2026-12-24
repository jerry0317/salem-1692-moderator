/**
 * Action handlers for game state updates.
 * Pure: never mutates the input state. Every action is authorised against the sender's
 * player id (resolved by the host from the connection), the phase and the sender's role.
 * A rejected action returns the input state unchanged (same reference).
 */

import { GameState, GamePhase, CardType, WitchVote } from '../types';
import { getRandomMessage, WITCH_FOUND_MESSAGES, ALL_CARDS_REVEALED_MESSAGES } from '../constants';
import {
  cloneState, createLog, revealCard, applyWinCheck, isWitchTeam, holdsActiveConstable,
  getLeftNeighborId, hiddenCards, reshuffleHidden, witchConsensusTarget, completeConspiracy,
  conspiracyPickers,
} from './rules';
import { applyNightDamage } from './phaseTransitions';

const NIGHT_PHASES = new Set<GamePhase>([
  GamePhase.NIGHT_INITIAL_WITCH, GamePhase.NIGHT_WITCH_VOTE,
  GamePhase.NIGHT_CONSTABLE, GamePhase.NIGHT_CONFESSION,
]);

const confirm = (s: GameState, playerId: string) => {
  if (!s.nightConfirmations.includes(playerId)) s.nightConfirmations = [...s.nightConfirmations, playerId];
};

/** Record a witch vote; ghost witch-team members always mirror the latest real vote (R12.5). */
const recordWitchVote = (s: GameState, voterId: string, targetId: string): void => {
  const voter = s.players.find(p => p.id === voterId)!;
  const target = s.players.find(p => p.id === targetId)!;
  const votes: WitchVote[] = s.witchVotes.filter(v => v.voterId !== voterId && !s.players.find(p => p.id === v.voterId)?.isGhost);
  votes.push({ voterId, witchName: voter.name, targetId, targetName: target.name });
  for (const ghost of s.players.filter(p => p.isGhost && p.hasRevealedWitch && !p.isDead)) {
    votes.push({ voterId: ghost.id, witchName: ghost.name, targetId, targetName: target.name });
  }
  s.witchVotes = votes;
};

export function processPlayerAction(
  state: GameState,
  playerId: string,
  action: string,
  data: any
): GameState {
  const s = cloneState(state);
  const me = s.players.find(p => p.id === playerId);
  // Only seated, real players can act; nothing happens in LOBBY or after the game.
  if (!me || me.isGhost) return state;
  if (s.phase === GamePhase.LOBBY || s.phase === GamePhase.GAME_OVER) return state;
  data = data || {};
  const alive = !me.isDead;
  const findAlive = (id: any) => s.players.find(p => p.id === id && !p.isDead);

  switch (action) {
    case 'ACCUSE_START': {
      const target = findAlive(data.targetId);
      if (s.phase !== GamePhase.DAY || !alive || !target || target.id === me.id || s.pendingAccusation) return state;
      s.pendingAccusation = {
        accuserId: me.id, accuserName: me.name, targetId: target.id, targetName: target.name,
        accepted: !!target.isGhost, // ghosts cannot object
      };
      s.logs.push(createLog(`${me.name} accuses ${target.name}!`));
      if (target.isGhost) s.logs.push(createLog('The ghost cannot object...'));
      break;
    }
    case 'ACCUSE_ACCEPT': {
      if (!s.pendingAccusation || s.pendingAccusation.targetId !== me.id || s.pendingAccusation.accepted) return state;
      s.pendingAccusation = { ...s.pendingAccusation, accepted: true };
      s.logs.push(createLog(`${s.pendingAccusation.targetName} accepts the accusation.`));
      break;
    }
    case 'ACCUSE_CANCEL': {
      const pa = s.pendingAccusation;
      if (!pa) return state;
      if (pa.accuserId !== me.id && pa.targetId !== me.id && !me.isHost) return state;
      s.logs.push(createLog(`Accusation against ${pa.targetName} was withdrawn.`));
      s.pendingAccusation = null;
      break;
    }
    case 'ACCUSE_REVEAL': {
      const pa = s.pendingAccusation;
      if (s.phase !== GamePhase.DAY || !pa?.accepted || pa.accuserId !== me.id) return state;
      const target = findAlive(pa.targetId);
      const card = target?.cards.find(c => c.id === data.cardId && !c.isRevealed);
      if (!target || !card) return state;
      s.logs.push(createLog(`${target.name} revealed ${card.type}!`));
      const died = revealCard(s, target, card);
      if (card.type === CardType.WITCH && died) s.logs.push(createLog(getRandomMessage(WITCH_FOUND_MESSAGES, target.name)));
      else if (died) s.logs.push(createLog(getRandomMessage(ALL_CARDS_REVEALED_MESSAGES, target.name)));
      s.pendingAccusation = null;
      break;
    }
    case 'NIGHT_CONFIRM': {
      if (!NIGHT_PHASES.has(s.phase) || !alive || s.nightConfirmations.includes(me.id)) return state;
      confirm(s, me.id);
      if (data.fakeTargetId && s.players.some(p => p.id === data.fakeTargetId)) {
        s.fakeVotes = { ...s.fakeVotes, [data.fakeTargetId]: (s.fakeVotes[data.fakeTargetId] || 0) + 1 };
      }
      break;
    }
    case 'BLACK_CAT': {
      const target = findAlive(data.targetId);
      if (s.phase !== GamePhase.NIGHT_INITIAL_WITCH || !alive || !isWitchTeam(me) || !target) return state;
      recordWitchVote(s, me.id, target.id);
      const agreed = witchConsensusTarget(s.witchVotes);
      s.players.forEach(p => { p.hasBlackCat = !!agreed && p.id === agreed; });
      confirm(s, me.id);
      break;
    }
    case 'KILL_VOTE': {
      const target = findAlive(data.targetId);
      if (s.phase !== GamePhase.NIGHT_WITCH_VOTE || !alive || !isWitchTeam(me) || !target) return state;
      recordWitchVote(s, me.id, target.id);
      // Witches must agree (R7.4 guidance); disagreement leaves no target until they re-point.
      s.nightKillTargetId = witchConsensusTarget(s.witchVotes);
      confirm(s, me.id);
      break;
    }
    case 'GUARD_VOTE': {
      const target = findAlive(data.targetId);
      if (s.phase !== GamePhase.NIGHT_CONSTABLE || !holdsActiveConstable(me) || !target) return state;
      if (target.id === me.id && !s.isSmallGameMode) return state; // self-protect only in 2-3p (R12.6)
      s.constableGuardId = target.id;
      confirm(s, me.id);
      break;
    }
    case 'GUARD_SKIP': {
      if (s.phase !== GamePhase.NIGHT_CONSTABLE || !holdsActiveConstable(me) || !s.isSmallGameMode) return state;
      s.constableGuardId = 'SKIP';
      confirm(s, me.id);
      break;
    }
    case 'SELF_REVEAL': {
      // Confession: only within the confession window, own hidden card (R7.6).
      if (s.phase !== GamePhase.NIGHT_CONFESSION || !alive) return state;
      const card = me.cards.find(c => c.id === data.cardId && !c.isRevealed);
      if (!card) return state;
      s.logs.push(createLog(`${me.name} confessed to seek safety.`));
      const died = revealCard(s, me, card);
      if (!died) me.immune = true;
      else s.logs.push(createLog(card.type === CardType.WITCH
        ? getRandomMessage(WITCH_FOUND_MESSAGES, me.name)
        : getRandomMessage(ALL_CARDS_REVEALED_MESSAGES, me.name)));
      confirm(s, me.id);
      break;
    }
    case 'CONFESSION_PASS': {
      if (s.phase !== GamePhase.NIGHT_CONFESSION || !alive || s.nightConfirmations.includes(me.id)) return state;
      confirm(s, me.id);
      break;
    }
    case 'SHUFFLE_HAND': {
      me.cards = reshuffleHidden(me);
      break;
    }
    case 'SHUFFLE_GHOST': {
      const ghost = s.players.find(p => p.id === data.ghostId && p.isGhost && !p.isDead);
      if (!ghost || !alive || !s.isSmallGameMode) return state;
      ghost.cards = reshuffleHidden(ghost);
      break;
    }
    case 'NIGHT_DAMAGE_SELECT': {
      const sel = s.nightDamageSelection;
      if (s.phase !== GamePhase.NIGHT_RESOLUTION || !sel || (sel.chooserId !== me.id && !me.isHost)) return state;
      const next = applyNightDamage(state, Array.isArray(data.cardIds) ? data.cardIds : []);
      return next;
    }
    case 'TRIGGER_CONSPIRACY': {
      if (s.phase !== GamePhase.DAY || !me.isHost) return state;
      s.phase = GamePhase.CONSPIRACY;
      s.conspiracySelections = [];
      s.pendingAccusation = null;
      s.logs.push(createLog('Conspiracy begins! Each player selects a hidden card from their left neighbor.'));
      // Nobody able to pick (e.g. everyone else has no hidden cards): finish straight away.
      if (conspiracyPickers(s).length === 0) return completeConspiracy(s);
      return s;
    }
    case 'CONSPIRACY_SELECT':
    case 'CONSPIRACY_SELECT_FOR_OTHER': {
      if (s.phase !== GamePhase.CONSPIRACY) return state;
      const forId = action === 'CONSPIRACY_SELECT_FOR_OTHER' ? data.forPlayerId : me.id;
      if (action === 'CONSPIRACY_SELECT_FOR_OTHER' && !me.isHost) return state;
      const picker = findAlive(forId);
      if (!picker || picker.isGhost) return state;
      const left = s.players.find(p => p.id === getLeftNeighborId(s.players, picker.id));
      if (!left || !hiddenCards(left).some(c => c.id === data.cardId)) return state;
      s.conspiracySelections = [
        ...s.conspiracySelections.filter(x => x.playerId !== picker.id),
        { playerId: picker.id, selectedCardId: data.cardId },
      ];
      const pickers = conspiracyPickers(s).filter(p => !p.isDisconnected);
      if (pickers.every(p => s.conspiracySelections.some(x => x.playerId === p.id))) {
        return completeConspiracy(s);
      }
      return s;
    }
    default:
      return state;
  }

  return applyWinCheck(s);
}
