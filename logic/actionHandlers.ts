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
  conspiracyPickers, conspiracyReady, cardName,
} from './rules';
import { applyNightDamage } from './phaseTransitions';

const NIGHT_PHASES = new Set<GamePhase>([
  GamePhase.NIGHT_INITIAL_WITCH, GamePhase.NIGHT_WITCH_VOTE,
  GamePhase.NIGHT_CONSTABLE, GamePhase.NIGHT_CONFESSION,
]);

/**
 * Every role's taps behave the same way on the host, so the traffic that follows a tap never
 * depends on who tapped (logic/broadcast.ts):
 *  - a first seal, or a re-seal on a different name, is accepted and bumps the public stepTick,
 *    whether it is a Witch's vote, the Constable's guard or a Townsperson's decoy pick;
 *  - re-sealing exactly what was already sealed changes nothing and returns the input state.
 */
const alreadySealed = (state: GameState, playerId: string, vote: string | null | undefined, targetId: string) =>
  state.nightConfirmations.includes(playerId) && vote === targetId;

const stepKey = (s: GameState) => `${s.phase}:${s.turnCounter}`;
const tick = (s: GameState) => { s.stepTick = (s.stepTick || 0) + 1; };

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
      s.logs.push(createLog(`${me.name} cries out against ${target.name}.`));
      if (target.isGhost) s.logs.push(createLog(`${target.name} is a ghost and cannot object.`));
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
      s.logs.push(createLog(`The accusation against ${pa.targetName} is withdrawn.`));
      s.pendingAccusation = null;
      break;
    }
    case 'ACCUSE_REVEAL': {
      const pa = s.pendingAccusation;
      if (s.phase !== GamePhase.DAY || !pa?.accepted || pa.accuserId !== me.id) return state;
      const target = findAlive(pa.targetId);
      const card = target?.cards.find(c => c.id === data.cardId && !c.isRevealed);
      if (!target || !card) return state;
      s.logs.push(createLog(`${target.name} turns a card: ${cardName(card.type)}.`));
      const died = revealCard(s, target, card, 'trial');
      if (card.type === CardType.WITCH && died) s.logs.push(createLog(getRandomMessage(WITCH_FOUND_MESSAGES, target.name)));
      else if (died) s.logs.push(createLog(getRandomMessage(ALL_CARDS_REVEALED_MESSAGES, target.name)));
      s.pendingAccusation = null;
      break;
    }
    case 'NIGHT_CONFIRM': {
      if (!NIGHT_PHASES.has(s.phase) || !alive) return state;
      const fake = typeof data.fakeTargetId === 'string' && s.players.some(p => p.id === data.fakeTargetId) ? data.fakeTargetId as string : null;
      const step = stepKey(s);
      const prevSeal = s.fakeSeals?.[me.id];
      const prevFake = prevSeal && prevSeal.step === step ? prevSeal.targetId : null;
      if (s.nightConfirmations.includes(me.id)) {
        // A Townsperson's "Seal Y instead": accepted like a Witch's or the Constable's re-seal,
        // replacing the earlier decoy pick. The same name again changes nothing (like theirs).
        if (s.phase === GamePhase.NIGHT_CONFESSION || fake === prevFake) return state;
      }
      const tally = { ...s.fakeVotes };
      if (prevFake && s.nightConfirmations.includes(me.id)) {
        tally[prevFake] = (tally[prevFake] || 0) - 1;
        if (tally[prevFake] <= 0) delete tally[prevFake];
      }
      if (fake) tally[fake] = (tally[fake] || 0) + 1;
      s.fakeVotes = tally;
      s.fakeSeals = { ...(s.fakeSeals || {}), [me.id]: { step, targetId: fake } };
      confirm(s, me.id);
      tick(s);
      break;
    }
    case 'BLACK_CAT': {
      const target = findAlive(data.targetId);
      if (s.phase !== GamePhase.NIGHT_INITIAL_WITCH || !alive || !isWitchTeam(me) || !target) return state;
      if (alreadySealed(state, me.id, state.witchVotes.find(v => v.voterId === me.id)?.targetId, target.id)) return state;
      recordWitchVote(s, me.id, target.id);
      const agreed = witchConsensusTarget(s.witchVotes);
      s.players.forEach(p => { p.hasBlackCat = !!agreed && p.id === agreed; });
      confirm(s, me.id);
      tick(s);
      break;
    }
    case 'KILL_VOTE': {
      const target = findAlive(data.targetId);
      if (s.phase !== GamePhase.NIGHT_WITCH_VOTE || !alive || !isWitchTeam(me) || !target) return state;
      if (alreadySealed(state, me.id, state.witchVotes.find(v => v.voterId === me.id)?.targetId, target.id)) return state;
      recordWitchVote(s, me.id, target.id);
      // Witches must agree (R7.4 guidance); disagreement leaves no target until they re-point.
      s.nightKillTargetId = witchConsensusTarget(s.witchVotes);
      confirm(s, me.id);
      tick(s);
      break;
    }
    case 'GUARD_VOTE': {
      const target = findAlive(data.targetId);
      if (s.phase !== GamePhase.NIGHT_CONSTABLE || !holdsActiveConstable(me) || !target) return state;
      if (target.id === me.id && !s.isSmallGameMode) return state; // self-protect only in 2-3p (R12.6)
      if (alreadySealed(state, me.id, state.constableGuardId, target.id)) return state;
      s.constableGuardId = target.id;
      confirm(s, me.id);
      tick(s);
      break;
    }
    case 'GUARD_SKIP': {
      if (s.phase !== GamePhase.NIGHT_CONSTABLE || !holdsActiveConstable(me) || !s.isSmallGameMode) return state;
      if (alreadySealed(state, me.id, state.constableGuardId, 'SKIP')) return state;
      s.constableGuardId = 'SKIP';
      confirm(s, me.id);
      tick(s);
      break;
    }
    case 'SELF_REVEAL': {
      // Confession: only within the confession window, own hidden card (R7.6).
      if (s.phase !== GamePhase.NIGHT_CONFESSION || !alive) return state;
      const card = me.cards.find(c => c.id === data.cardId && !c.isRevealed);
      if (!card) return state;
      s.logs.push(createLog(`${me.name} confesses and turns a card: ${cardName(card.type)}.`));
      const died = revealCard(s, me, card, 'confession');
      if (!died) me.immune = true;
      else s.logs.push(createLog(card.type === CardType.WITCH
        ? `${me.name} has confessed to witchcraft and is gone.`
        : `${me.name} has no face-down card left and is gone.`));
      confirm(s, me.id);
      tick(s);
      break;
    }
    case 'CONFESSION_PASS': {
      if (s.phase !== GamePhase.NIGHT_CONFESSION || !alive || s.nightConfirmations.includes(me.id)) return state;
      confirm(s, me.id);
      tick(s);
      break;
    }
    case 'SHUFFLE_HAND': {
      me.cards = reshuffleHidden(me);
      break;
    }
    case 'SHUFFLE_GHOST': {
      // The host now shuffles the ghost's cards in the same update as the look (logic/session.ts
      // peekGhost), so the look never depends on the asker sending this. Kept as a no-op for
      // older clients.
      return state;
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
      s.logs.push(createLog('A Conspiracy. Each player takes a face-down card from the player on their left.'));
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
      // A changed pick keeps its place, so the list's order never shows who changed their mind.
      const pick = { playerId: picker.id, selectedCardId: data.cardId };
      const before = s.conspiracySelections.find(x => x.playerId === picker.id);
      if (before && before.selectedCardId === pick.selectedCardId) return state; // same card again: nothing changes
      s.conspiracySelections = before
        ? s.conspiracySelections.map(x => x.playerId === picker.id ? pick : x)
        : [...s.conspiracySelections, pick];
      tick(s);
      if (conspiracyReady(s)) return completeConspiracy(s);
      return s;
    }
    default:
      return state;
  }

  return applyWinCheck(s);
}
