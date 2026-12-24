/** Host reopens an offline seat mid-game (a player tapped Leave by mistake). */
import { describe, it, expect } from 'vitest';
import { CardType, GamePhase, GameState, Player } from '../types';
import { INITIAL_GAME_STATE } from '../constants';
import { hostJoin, hostLeave, hostToggleReopen, hostRejoinHello, makeNonce } from '../logic/session';
import { redactStateFor } from '../logic/view';

const N = CardType.NOT_A_WITCH, W = CardType.WITCH;
const mk = (id: string, name: string, extra: Partial<Player> = {}): Player => ({
  id, name, peerId: `peer-${id}`, isHost: false, isDead: false, hasBlackCat: false,
  cards: [W, N].map((t, i) => ({ id: `${id}${i}`, type: t, isRevealed: false })),
  hasRevealedWitch: false, immune: false, isDisconnected: false, ...extra,
});
const game = (): GameState => ({
  ...INITIAL_GAME_STATE, roomId: 'ROOM', phase: GamePhase.DAY, turnCounter: 1, logs: [],
  players: [mk('HOST', 'Host', { isHost: true, peerId: 'HOST' }), mk('sA', 'Abigail'), mk('sB', 'Bart')],
  playerTokens: { sA: 'tok-A', sB: 'tok-B' },
});

describe('reopening a seat', () => {
  it('a left seat stays closed until the host reopens it', () => {
    const s = hostLeave(game(), 'peer-sA');
    expect(hostJoin(s, 'newconn', 'Abigail', 'sNEW', 'tok-new').error?.code).toBe('started');
  });

  it('after reopening, a JOIN with the same name (any case) takes the seat with its cards and a fresh token', () => {
    let s = hostLeave(game(), 'peer-sA');
    s = hostToggleReopen(s, 'sA');
    const r = hostJoin(s, 'newconn', '  abigail ', 'sNEW', 'tok-new');
    expect(r.error).toBeUndefined();
    expect(r.welcome).toEqual({ seatId: 'sA', token: 'tok-new' });
    const seat = r.state.players.find(p => p.id === 'sA')!;
    expect(seat.peerId).toBe('newconn');
    expect(seat.isDisconnected).toBe(false);
    expect(seat.cards.map(c => c.id)).toEqual(['sA0', 'sA1']);
    expect(r.state.players).toHaveLength(3);
    expect(r.state.playerTokens?.sA).toBe('tok-new');
    expect(r.state.reopenedSeats).toEqual([]);
    // The seat is closed again: a second JOIN under that name is refused.
    expect(hostJoin(r.state, 'other', 'Abigail', 'sX', 'tok-x').error?.code).toBe('started');
  });

  it('a different name cannot take a reopened seat', () => {
    let s = hostLeave(game(), 'peer-sA');
    s = hostToggleReopen(s, 'sA');
    expect(hostJoin(s, 'newconn', 'Bart', 'sNEW', 'tok').error?.code).toBe('started');
    expect(hostJoin(s, 'newconn', 'Mallory', 'sNEW', 'tok').error?.code).toBe('started');
  });

  it('only offline, non-host seats can be reopened, and toggling again closes it', () => {
    const s = game();
    expect(hostToggleReopen(s, 'sB').reopenedSeats ?? []).toEqual([]); // online
    expect(hostToggleReopen(s, 'HOST').reopenedSeats ?? []).toEqual([]);
    let t = hostToggleReopen(hostLeave(s, 'peer-sA'), 'sA');
    expect(t.reopenedSeats).toEqual(['sA']);
    t = hostToggleReopen(t, 'sA');
    expect(t.reopenedSeats).toEqual([]);
    expect(hostJoin(t, 'newconn', 'Abigail', 'sNEW', 'tok').error?.code).toBe('started');
  });

  it('the old token no longer opens the seat after it is retaken', () => {
    let s = hostToggleReopen(hostLeave(game(), 'peer-sA'), 'sA');
    s = hostJoin(s, 'newconn', 'Abigail', 'sNEW', 'tok-new').state;
    const r = hostRejoinHello(s, 'sA', 'c'.repeat(16), makeNonce());
    expect(r.challenge).toBeDefined(); // seat still claimable, but only with the new token
    expect(s.playerTokens?.sA).not.toBe('tok-A');
  });

  it('reopened seats never reach a phone', () => {
    const s = hostToggleReopen(hostLeave(game(), 'peer-sA'), 'sA');
    expect('reopenedSeats' in redactStateFor(s, 'sB')).toBe(false);
    expect('reopenedSeats' in redactStateFor(s, 'HOST')).toBe(false);
  });
});
