import { describe, it, expect } from 'vitest';
import { Card, CardType, GamePhase, GameState, Player } from '../types';
import { INITIAL_GAME_STATE } from '../constants';
import { processPlayerAction } from '../logic/actionHandlers';
import { advancePhase, resolveNight, applyNightDamage } from '../logic/phaseTransitions';
import { getFrameChooserId, completeConspiracy } from '../logic/rules';
import { redactStateFor } from '../logic/view';
import { peekGhostCard } from '../logic/session';

let n = 0;
const card = (type: CardType, isRevealed = false): Card => ({ id: `c${n++}`, type, isRevealed });
const N = CardType.NOT_A_WITCH, W = CardType.WITCH, C = CardType.CONSTABLE;
const player = (id: string, types: CardType[], extra: Partial<Player> = {}): Player => ({
  id, name: id, peerId: id, isHost: false, isDead: false, hasBlackCat: false,
  cards: types.map(t => card(t)), hasRevealedWitch: types.includes(W), immune: false, ...extra,
});
const game = (players: Player[], extra: Partial<GameState> = {}): GameState => ({
  ...INITIAL_GAME_STATE, roomId: 'ROOM', phase: GamePhase.DAY, players, ...extra,
});
const get = (s: GameState, id: string) => s.players.find(p => p.id === id)!;

describe('2-3p frame chooser (R12.7)', () => {
  const two = [player('P1', [N], { isHost: true }), player('G1', [N], { isGhost: true }), player('P2', [N]), player('G2', [N], { isGhost: true })];
  it('chooserSkipsGhosts2p: framed real player -> the other real player, never a ghost', () => {
    expect(getFrameChooserId(two, 'P1')).toBe('P2');
    expect(getFrameChooserId(two, 'P2')).toBe('P1');
  });
  it('chooserForGhostTarget: framed ghost -> real player on its left', () => {
    expect(getFrameChooserId(two, 'G2')).toBe('P2');
    expect(getFrameChooserId(two, 'G1')).toBe('P1');
    const three = [player('A', [N]), player('B', [N]), player('Cc', [N]), player('G', [N], { isGhost: true })];
    expect(getFrameChooserId(three, 'A')).toBe('Cc');
    expect(getFrameChooserId(three, 'G')).toBe('Cc');
  });
  it('smallFrameCompletes: chooser reveal moves to DAY (no softlock)', () => {
    const ps = [player('P1', [N, N, N, N, N], { isHost: true }), player('G1', [N, N, N, N, W], { isGhost: true }), player('P2', [N, N, N, N, C]), player('G2', [N, N, N, N, N], { isGhost: true })];
    let s = game(ps, { phase: GamePhase.NIGHT_RESOLUTION, isSmallGameMode: true, nightKillTargetId: 'P1' });
    s = resolveNight(s, true);
    expect(s.nightDamageSelection?.chooserId).toBe('P2');
    const ids = get(s, 'P1').cards.slice(0, 2).map(c => c.id);
    expect(processPlayerAction(s, 'P2', 'NIGHT_DAMAGE_SELECT', { cardIds: ids.slice(0, 1) })).toBe(s); // must be exactly 2
    s = processPlayerAction(s, 'P2', 'NIGHT_DAMAGE_SELECT', { cardIds: ids });
    expect(s.phase).toBe(GamePhase.DAY);
    expect(get(s, 'P1').cards.filter(c => c.isRevealed)).toHaveLength(2);
  });
  it('hostForceResolvesFrame: Next Phase in a pending frame reveals 2 random cards', () => {
    const ps = [player('P1', [N, N, N, N, N], { isHost: true }), player('G1', [N, N, N, N, W], { isGhost: true }), player('P2', [N, N, N, N, C]), player('G2', [N, N, N, N, N], { isGhost: true })];
    let s = resolveNight(game(ps, { phase: GamePhase.NIGHT_RESOLUTION, isSmallGameMode: true, nightKillTargetId: 'P2' }), true);
    s = advancePhase(s, GamePhase.NIGHT_RESOLUTION);
    expect(s.phase === GamePhase.DAY || s.phase === GamePhase.GAME_OVER).toBe(true);
    expect(get(s, 'P2').cards.filter(c => c.isRevealed)).toHaveLength(2);
  });
});

describe('reveal rules', () => {
  it('confessLastCardEliminates (R7.6, R9.1a)', () => {
    const a = player('A', [N, N]); a.cards[0].isRevealed = true;
    let s = game([player('H', [W, N], { isHost: true }), a, player('B', [W, N]), player('D', [N, N])], { phase: GamePhase.NIGHT_CONFESSION });
    s = processPlayerAction(s, 'A', 'SELF_REVEAL', { cardId: a.cards[1].id });
    expect(get(s, 'A').isDead).toBe(true);
  });
  it('lateSelfRevealRejected: confession outside NIGHT_CONFESSION is ignored', () => {
    const s = game([player('H', [W], { isHost: true }), player('A', [N, N])], { phase: GamePhase.NIGHT_RESOLUTION });
    expect(processPlayerAction(s, 'A', 'SELF_REVEAL', { cardId: get(s, 'A').cards[0].id })).toBe(s);
  });
  it('oneOfTwoWitchesSurvives (R5.4 current, R10.3)', () => {
    let s = game([player('H', [N, N], { isHost: true }), player('A', [W, W, N]), player('B', [N, N])], {
      pendingAccusation: { accuserId: 'H', accuserName: 'H', targetId: 'A', targetName: 'A', accepted: true },
    });
    const w = get(s, 'A').cards[0];
    s = processPlayerAction(s, 'H', 'ACCUSE_REVEAL', { cardId: w.id });
    expect(get(s, 'A').isDead).toBe(false);
    expect(s.phase).toBe(GamePhase.DAY);
  });
  it('blackCatDiscardedOnDeath (R9.2) and winner stored in state', () => {
    let s = game([player('H', [N, N], { isHost: true }), player('A', [W, N], { hasBlackCat: true }), player('B', [N, N]), player('D', [N, N])], {
      pendingAccusation: { accuserId: 'H', accuserName: 'H', targetId: 'A', targetName: 'A', accepted: true },
    });
    s = processPlayerAction(s, 'H', 'ACCUSE_REVEAL', { cardId: get(s, 'A').cards[0].id });
    expect(get(s, 'A').isDead).toBe(true);
    expect(get(s, 'A').hasBlackCat).toBe(false);
    expect(s.phase).toBe(GamePhase.GAME_OVER);
    expect(s.winner).toBe('TOWN_WIN');
  });
});

describe('state machine', () => {
  it('lobbyActionDoesNotEndGame', () => {
    const s = { ...INITIAL_GAME_STATE, players: [player('H', [], { isHost: true }), player('X', [])] };
    const out = processPlayerAction(s, 'X', 'ANYTHING', {});
    expect(out.phase).toBe(GamePhase.LOBBY);
  });
  it('advanceIsPhaseGuarded: a stale second click is a no-op', () => {
    const s0 = game([player('H', [W], { isHost: true }), player('A', [N])], { phase: GamePhase.NIGHT_INITIAL_WITCH });
    const s1 = advancePhase(s0, GamePhase.NIGHT_INITIAL_WITCH);
    expect(s1.phase).toBe(GamePhase.DAY);
    expect(advancePhase(s1, GamePhase.NIGHT_INITIAL_WITCH)).toBe(s1);
  });
  it('pendingAccusationClearedAtNight', () => {
    const s = game([player('H', [W], { isHost: true }), player('A', [N])], {
      pendingAccusation: { accuserId: 'H', accuserName: 'H', targetId: 'A', targetName: 'A', accepted: false },
    });
    expect(advancePhase(s, GamePhase.DAY).pendingAccusation).toBeNull();
  });
  it('conspiracyNotBlockedByOfflineOrCardless', () => {
    const b = player('B', [N]); b.cards[0].isRevealed = false;
    const d = player('D', [N, N], { isDisconnected: true });
    const e = player('E', [N]); e.cards[0].isRevealed = true; // alive with 0 hidden (edge)
    let s = game([player('H', [W, N], { isHost: true }), b, d, e, player('F', [N, N])]);
    s = processPlayerAction(s, 'H', 'TRIGGER_CONSPIRACY', {});
    expect(s.phase).toBe(GamePhase.CONSPIRACY);
    const pick = (who: string, from: string) => {
      const c = get(s, from).cards.find(x => !x.isRevealed)!;
      s = processPlayerAction(s, who, 'CONSPIRACY_SELECT', { cardId: c.id });
    };
    pick('H', 'F'); pick('B', 'H'); pick('E', 'D');
    // F's left is E (no hidden cards) so F is not required; D is offline -> random.
    expect(s.phase).toBe(GamePhase.DAY);
  });
  it('conspiracyHostForceFinish', () => {
    let s = game([player('H', [W, N], { isHost: true }), player('A', [N, N]), player('B', [N, N]), player('D', [N, N])], { phase: GamePhase.CONSPIRACY });
    s = advancePhase(s, GamePhase.CONSPIRACY);
    expect(s.phase === GamePhase.DAY || s.phase === GamePhase.GAME_OVER).toBe(true);
  });
  it('convertedLastTownspersonLoses (R10.2 current)', () => {
    const s0 = game([player('A', [W, N], { isHost: true }), player('B', [N, N], { isDead: true }), player('D', [N, N])], { phase: GamePhase.CONSPIRACY });
    get(s0, 'B').cards.forEach(c => (c.isRevealed = true));
    const witch = get(s0, 'A').cards.find(c => c.type === W)!;
    // D's left is A: D takes the Witch card.
    const s = completeConspiracy({ ...s0, conspiracySelections: [{ playerId: 'D', selectedCardId: witch.id }] });
    expect(s.phase).toBe(GamePhase.GAME_OVER);
    expect(s.winner).toBe('WITCH_WIN');
    expect(s.losers).toEqual(['D']);
  });
});

describe('witch votes & authorisation', () => {
  const base = () => game([
    player('H', [N, N], { isHost: true }), player('A', [W, N]), player('B', [W, N]), player('Cc', [C, N]), player('D', [N, N]),
  ], { phase: GamePhase.NIGHT_WITCH_VOTE });
  it('witchDisagreementNoTarget (R7.4)', () => {
    let s = processPlayerAction(base(), 'A', 'KILL_VOTE', { targetId: 'D' });
    expect(s.nightKillTargetId).toBe('D');
    s = processPlayerAction(s, 'B', 'KILL_VOTE', { targetId: 'H' });
    expect(s.nightKillTargetId).toBeNull();
    s = processPlayerAction(s, 'B', 'KILL_VOTE', { targetId: 'D' });
    expect(s.nightKillTargetId).toBe('D');
  });
  it('ghostWitchVoteFollowsLatest', () => {
    let s = game([player('P1', [W, N], { isHost: true }), player('G1', [N, N], { isGhost: true, hasRevealedWitch: true }), player('P2', [N, N]), player('G2', [N, N], { isGhost: true })],
      { phase: GamePhase.NIGHT_WITCH_VOTE, isSmallGameMode: true });
    s = processPlayerAction(s, 'P1', 'KILL_VOTE', { targetId: 'P2' });
    s = processPlayerAction(s, 'P1', 'KILL_VOTE', { targetId: 'G2' });
    expect(s.witchVotes.every(v => v.targetId === 'G2')).toBe(true);
    expect(s.nightKillTargetId).toBe('G2');
  });
  it('rejectsUnauthorisedActions', () => {
    const s = base();
    expect(processPlayerAction(s, 'D', 'KILL_VOTE', { targetId: 'A' })).toBe(s);
    expect(processPlayerAction(s, 'NOBODY', 'KILL_VOTE', { targetId: 'A' })).toBe(s);
    const day = { ...s, phase: GamePhase.DAY };
    expect(processPlayerAction(day, 'D', 'TRIGGER_CONSPIRACY', {})).toBe(day);
    const night = { ...s, phase: GamePhase.NIGHT_CONSTABLE };
    expect(processPlayerAction(night, 'D', 'GUARD_VOTE', { targetId: 'D' })).toBe(night);
    expect(processPlayerAction(night, 'Cc', 'GUARD_VOTE', { targetId: 'Cc' })).toBe(night); // no self-gavel 4+p
    expect(processPlayerAction(night, 'Cc', 'GUARD_VOTE', { targetId: 'D' }).constableGuardId).toBe('D');
  });
});

describe('redacted views', () => {
  it('redactsSecretsForTown', () => {
    let s = game([player('H', [N, N], { isHost: true }), player('A', [W, N]), player('Cc', [C, N]), player('D', [N, N])],
      { phase: GamePhase.NIGHT_WITCH_VOTE, playerTokens: { A: 'secret' } });
    s = processPlayerAction(s, 'A', 'KILL_VOTE', { targetId: 'D' });
    s = advancePhase(s, GamePhase.NIGHT_WITCH_VOTE);
    s = processPlayerAction(s, 'Cc', 'GUARD_VOTE', { targetId: 'H' });
    const v = redactStateFor(s, 'D');
    expect(v.playerTokens).toBeUndefined();
    expect(v.witchVotes).toEqual([]);
    expect(v.nightKillTargetId).toBeNull();
    expect(v.constableGuardId).toBeNull();
    expect(get(v, 'A').hasRevealedWitch).toBe(false);
    expect(get(v, 'A').cards.every(c => c.type === null)).toBe(true);
    expect(get(v, 'D').cards.every(c => c.type === N)).toBe(true);
    expect(redactStateFor(s, 'Cc').constableGuardId).toBe('H');
    expect(redactStateFor(s, 'A').nightKillTargetId).toBe('D');
    const atResolution = redactStateFor({ ...s, phase: GamePhase.NIGHT_RESOLUTION }, 'D');
    expect(atResolution.nightKillTargetId).toBe('D');
  });
  it('ghostPeekReturnsTheCardTypeOnly', () => {
    const s = game([player('P1', [N], { isHost: true }), player('G1', [W], { isGhost: true }), player('P2', [N]), player('G2', [N], { isGhost: true })], { isSmallGameMode: true });
    expect(peekGhostCard(s, 'P2', 'G1')?.type).toBe(W);
    expect(peekGhostCard(s, 'P2', 'G1')?.id).toBe('');
    expect(peekGhostCard({ ...s, phase: GamePhase.NIGHT_CONFESSION }, 'P2', 'G1')).toBeNull();
  });
});

it('applyNightDamageRejectsForeignCards', () => {
  const ps = [player('P1', [N, N, N], { isHost: true }), player('G1', [W, N, N], { isGhost: true }), player('P2', [N, N, N]), player('G2', [N, N, N], { isGhost: true })];
  const s = game(ps, { phase: GamePhase.NIGHT_RESOLUTION, isSmallGameMode: true, nightKillTargetId: 'P1',
    nightDamageSelection: { targetId: 'P1', chooserId: 'P2', pendingReveal: true } });
  expect(applyNightDamage(s, get(s, 'G1').cards.slice(0, 2).map(c => c.id))).toBe(s);
});

describe('black cat secrecy (first night)', () => {
  it('no phone sees the Black Cat before Day, witches included (P2)', () => {
    const base = { ...INITIAL_GAME_STATE, phase: GamePhase.NIGHT_INITIAL_WITCH, roomId: 'R',
      players: [
        { id: 'W', name: 'W', peerId: 'W', isHost: false, isDead: false, hasBlackCat: false, cards: [], hasRevealedWitch: true, immune: false },
        { id: 'T', name: 'T', peerId: 'T', isHost: true, isDead: false, hasBlackCat: true, cards: [], hasRevealedWitch: false, immune: false },
      ] } as GameState;
    expect(redactStateFor(base, 'T').players.find(p => p.id === 'T')!.hasBlackCat).toBe(false);
    expect(redactStateFor(base, 'W').players.find(p => p.id === 'T')!.hasBlackCat).toBe(false);
    const day = { ...base, phase: GamePhase.DAY };
    expect(redactStateFor(day, 'T').players.find(p => p.id === 'T')!.hasBlackCat).toBe(true);
    expect(redactStateFor(day, 'W').players.find(p => p.id === 'T')!.hasBlackCat).toBe(true);
  });
});
