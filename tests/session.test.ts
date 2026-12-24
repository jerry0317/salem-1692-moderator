/**
 * Seat ownership, the rejoin handshake, host fan-out and randomness (P4, P6, P7, P16, P22, P41).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { CardType, GamePhase, GameState, MAX_PLAYERS, Player } from '../types';
import { INITIAL_GAME_STATE } from '../constants';
import {
  hostJoin, hostRejoinHello, hostRejoinFinish, unbindConnection, hostDisconnect, hostLeave,
  restoreHostState, expireUnclaimedSeats, seatOfConnection, hostProof, seatProof, makeSeatId, makeToken, makeNonce, peekGhost,
} from '../logic/session';
import { planUpdates, markSent, Outbox } from '../logic/broadcast';
import { processPlayerAction } from '../logic/actionHandlers';
import { advancePhase, resolveNight } from '../logic/phaseTransitions';
import { completeConspiracy, reshuffleHidden, createLog } from '../logic/rules';
import { redactStateFor } from '../logic/view';
import { distributeCards } from '../utils/gameLogic';
import { roomCode, ROOM_CODE_ALPHABET, randomInt, randomId, secureShuffle } from '../logic/random';
import { hmacHex, sha256Hex } from '../logic/hmac';
import { classifyPeerError, peerFromUnavailable, clientPeerId } from '../services/peerService';

const N = CardType.NOT_A_WITCH, W = CardType.WITCH, C = CardType.CONSTABLE;
const mkPlayer = (id: string, types: CardType[], extra: Partial<Player> = {}): Player => ({
  id, name: id, peerId: `peer-${id}`, isHost: false, isDead: false, hasBlackCat: false,
  cards: types.map((t, i) => ({ id: `${id}${i}`, type: t, isRevealed: false })),
  hasRevealedWitch: types.includes(W), immune: false, isDisconnected: false, ...extra,
});
const mkGame = (players: Player[], extra: Partial<GameState> = {}): GameState => ({
  ...INITIAL_GAME_STATE, roomId: 'ROOM', phase: GamePhase.DAY, players, turnCounter: 1,
  logs: [], playerTokens: Object.fromEntries(players.filter(p => !p.isHost && !p.isGhost).map(p => [p.id, `tok-${p.id}`])), ...extra,
});
const lobby = () => mkGame([mkPlayer('HOST', [], { isHost: true, peerId: 'HOST' })], { phase: GamePhase.LOBBY, playerTokens: {} });
const table = () => mkGame([
  mkPlayer('HOST', [N, N, N], { isHost: true, peerId: 'HOST' }),
  mkPlayer('sVICTIM', [W, N, N]), mkPlayer('sB', [C, N, N]), mkPlayer('sC', [N, N, N]),
]);

describe('seats are not PeerJS ids, and a connection must prove itself (P4)', () => {
  it('JOIN in the lobby makes a new seat with a random id, bound to the connection', () => {
    const seat = makeSeatId(), token = makeToken();
    const r = hostJoin(lobby(), 'conn1', 'Prudence', seat, token);
    expect(r.error).toBeUndefined();
    expect(r.welcome).toEqual({ seatId: seat, token });
    const p = r.state.players.find(x => x.id === seat)!;
    expect(p.id).not.toBe('conn1');
    expect(p.peerId).toBe('conn1');
    expect(r.state.playerTokens?.[seat]).toBe(token);
    // The view never carries the connection id.
    expect(redactStateFor(r.state, 'HOST').players.every(x => x.peerId === '')).toBe(true);
  });

  it('JOIN never hands over an existing seat, and is refused once the game started', () => {
    const s = table();
    // A squatter connecting under the victim's old peer id gets nothing by JOIN.
    const r = hostJoin(s, 'peer-sVICTIM-squat', 'Anyone', makeSeatId(), makeToken());
    expect(r.error?.code).toBe('started');
    expect(r.state).toBe(s);
    expect(r.welcome).toBeUndefined();
    // Even reusing the exact peer id string after it was unbound: nothing.
    const unbound = unbindConnection(s, 'peer-sVICTIM');
    const r2 = hostJoin(unbound, 'peer-sVICTIM', 'Mallory', makeSeatId(), makeToken());
    expect(r2.welcome).toBeUndefined();
    expect(r2.error?.code).toBe('started');
  });

  it('a repeated JOIN on the same proven connection just gets its own WELCOME again', () => {
    const seat = makeSeatId();
    const a = hostJoin(lobby(), 'conn1', 'Prudence', seat, 'T1');
    const b = hostJoin(a.state, 'conn1', 'Prudence', makeSeatId(), 'T2');
    expect(b.state).toBe(a.state);
    expect(b.welcome).toEqual({ seatId: seat, token: 'T1' });
  });

  it('refuses names already taken, blank names and a full room', () => {
    let s = lobby();
    expect(hostJoin(s, 'c', '   ', 's1', 't').error?.code).toBe('name');
    s = hostJoin(s, 'c1', 'Mercy', 's1', 't1').state;
    expect(hostJoin(s, 'c2', 'mercy', 's2', 't2').error?.code).toBe('name-taken');
    for (let i = 2; s.players.length < MAX_PLAYERS; i++) s = hostJoin(s, `c${i}`, `P${i}`, `s${i}`, `t${i}`).state;
    expect(hostJoin(s, 'cX', 'One too many', 'sX', 'tX').error?.code).toBe('full');
  });

  it('a new connection under a bound peer id unbinds the seat: the squatter is sent nothing', () => {
    const s = table();
    const outbox: Outbox = new Map();
    planUpdates(s, outbox, 'HOST');
    const squatted = unbindConnection(s, 'peer-sVICTIM');
    const victim = squatted.players.find(p => p.id === 'sVICTIM')!;
    expect(victim.peerId).toBe('');
    expect(victim.isDisconnected).toBe(true);
    // A later state change: nothing goes to the victim's peer id.
    const next = processPlayerAction(squatted, 'sC', 'SHUFFLE_HAND', {});
    const sent = planUpdates(next, outbox, 'HOST');
    expect(sent.some(m => m.peerId === 'peer-sVICTIM')).toBe(false);
    // And it cannot act as the victim: no seat is bound to that connection.
    expect(seatOfConnection(squatted, 'peer-sVICTIM')).toBeUndefined();
    expect(unbindConnection(s, 'nobody')).toBe(s);
  });
});

describe('rejoin handshake (P4: tokens never cross the wire, the host proves itself)', () => {
  const s0 = unbindConnection(table(), 'peer-sVICTIM');
  const token = 'tok-sVICTIM';

  it('the real phone gets its seat back; the token itself is never sent', () => {
    const nc = makeNonce(), nh = makeNonce();
    const hello = { playerId: 'sVICTIM', nonce: nc };
    const h = hostRejoinHello(s0, hello.playerId, hello.nonce, nh);
    expect(h.challenge).toBeDefined();
    // The client checks the host knows its token.
    expect(h.challenge!.proof).toBe(hostProof(token, 'sVICTIM', nc, nh));
    const rejoin = { playerId: 'sVICTIM', proof: seatProof(token, 'sVICTIM', nc, nh) };
    const r = hostRejoinFinish(s0, 'newconn', h.challenge!.pending, rejoin.proof);
    expect(r.error).toBeUndefined();
    expect(r.welcome).toEqual({ seatId: 'sVICTIM' }); // no token resent
    const p = r.state.players.find(x => x.id === 'sVICTIM')!;
    expect(p.peerId).toBe('newconn');
    expect(p.isDisconnected).toBe(false);
    for (const m of [hello, { nonce: nh, proof: h.challenge!.proof }, rejoin]) expect(JSON.stringify(m)).not.toContain(token);
  });

  it('a squatter without the token cannot finish, cannot replay, and learns nothing reusable', () => {
    const nc = makeNonce();
    const h = hostRejoinHello(s0, 'sVICTIM', nc, makeNonce());
    // Guessing.
    expect(hostRejoinFinish(s0, 'evil', h.challenge!.pending, 'f'.repeat(64)).error?.code).toBe('bad-proof');
    // Replaying a proof seen for another challenge.
    const old = hostRejoinHello(s0, 'sVICTIM', nc, makeNonce());
    const oldProof = seatProof(token, 'sVICTIM', nc, old.challenge!.pending.hostNonce);
    expect(hostRejoinFinish(s0, 'evil', h.challenge!.pending, oldProof).error?.code).toBe('bad-proof');
    // No pending challenge on this connection.
    expect(hostRejoinFinish(s0, 'evil', undefined, oldProof).error?.code).toBe('bad-proof');
    expect(hostRejoinFinish(s0, 'evil', undefined, oldProof).state).toBe(s0);
  });

  it('someone squatting on the room code cannot fake the host: the client rejects its proof', () => {
    const nc = makeNonce(), nh = makeNonce();
    const fake = hmacHex('a guess', `host|sVICTIM|${nc}|${nh}`);
    expect(fake).not.toBe(hostProof(token, 'sVICTIM', nc, nh));
  });

  it('unknown seats, ghosts, the host seat and junk nonces are refused', () => {
    expect(hostRejoinHello(s0, 'sNOPE', makeNonce(), makeNonce()).error?.code).toBe('unknown-seat');
    expect(hostRejoinHello(s0, 'HOST', makeNonce(), makeNonce()).error?.code).toBe('unknown-seat');
    expect(hostRejoinHello(s0, 'sVICTIM', 'short', makeNonce()).error?.code).toBe('unknown-seat');
    expect(hostRejoinHello(s0, { evil: 1 }, makeNonce(), makeNonce()).error?.code).toBe('unknown-seat');
  });

  it('HMAC-SHA-256 matches RFC 4231 test vectors', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(hmacHex('Jefe', 'what do ya want for nothing?')).toBe('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843');
    const long = 'a'.repeat(1000);
    expect(sha256Hex(long)).toBe('41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3');
  });
});

describe('host bookkeeping around connections', () => {
  it('LEAVE in the lobby frees the seat and its token; later it only marks the seat away', () => {
    let s = hostJoin(lobby(), 'c1', 'Mercy', 's1', 't1').state;
    s = hostLeave(s, 'c1');
    expect(s.players.some(p => p.id === 's1')).toBe(false);
    expect(s.playerTokens?.s1).toBeUndefined();
    const t = hostLeave(table(), 'peer-sB');
    expect(t.players.find(p => p.id === 'sB')!.isDisconnected).toBe(true);
    expect(hostLeave(table(), 'HOST')).toEqual(table());
  });

  it('a reloaded host restores the game with every other seat unbound', () => {
    const r = restoreHostState(table(), 'HOST');
    expect(r.players.filter(p => !p.isHost).every(p => p.peerId === '')).toBe(true);
    expect(r.players.find(p => p.isHost)!.peerId).toBe('HOST');
    // Seats nobody reclaims are later marked offline, so the night gate stops waiting for them;
    // a reclaimed seat (bound again) is left alone.
    const back = { ...r, players: r.players.map(p => p.id === 'sB' ? { ...p, peerId: 'peer-sB2' } : p) };
    const x = expireUnclaimedSeats(back);
    expect(x.players.filter(p => !p.isHost && p.id !== 'sB').every(p => p.isDisconnected)).toBe(true);
    expect(x.players.find(p => p.id === 'sB')!.isDisconnected).toBe(false);
    expect(x.players.find(p => p.isHost)!.isDisconnected).toBe(false);
    expect(expireUnclaimedSeats(x)).toBe(x);
  });

  it('the frame chooser who drops is replaced by a player still here (T4)', () => {
    const ps = [mkPlayer('P1', [N, N, N, N, N], { isHost: true, peerId: 'P1' }), mkPlayer('G1', [W, N, N, N, N], { isGhost: true, peerId: '' }),
      mkPlayer('P2', [N, N, N, N, C]), mkPlayer('G2', [N, N, N, N, N], { isGhost: true, peerId: '' })];
    let s = mkGame(ps, { phase: GamePhase.NIGHT_RESOLUTION, isSmallGameMode: true, nightKillTargetId: 'G2' });
    s = resolveNight(s, true);
    expect(s.nightDamageSelection?.chooserId).toBe('P2');
    s = hostDisconnect(s, 'peer-P2');
    expect(s.nightDamageSelection?.chooserId).toBe('P1');
    // And an offline seat is never chosen in the first place.
    let t = mkGame(ps.map(p => p.id === 'P2' ? { ...p, isDisconnected: true } : p), { phase: GamePhase.NIGHT_RESOLUTION, isSmallGameMode: true, nightKillTargetId: 'G2' });
    t = resolveNight(t, true);
    expect(t.nightDamageSelection?.chooserId).toBe('P1');
  });

  it('a Conspiracy waiting only for a player who drops finishes (O1)', () => {
    let s = processPlayerAction(table(), 'HOST', 'TRIGGER_CONSPIRACY', {});
    const pickFrom = (who: string, from: string) => { s = processPlayerAction(s, who, 'CONSPIRACY_SELECT', { cardId: `${from}2` }); };
    pickFrom('HOST', 'sC'); pickFrom('sVICTIM', 'HOST'); pickFrom('sB', 'sVICTIM');
    expect(s.phase).toBe(GamePhase.CONSPIRACY);
    s = hostDisconnect(s, 'peer-sC');
    expect(s.phase === GamePhase.DAY || s.phase === GamePhase.GAME_OVER).toBe(true);
  });
});

describe('host fan-out (P6, P20)', () => {
  const five = () => mkGame(['HOST', 'sA', 'sB', 'sC', 'sD'].map((id, i) =>
    mkPlayer(id, [i === 1 ? W : N, i === 2 ? C : N, N], { isHost: id === 'HOST', peerId: id === 'HOST' ? 'HOST' : `peer-${id}` })),
  { phase: GamePhase.NIGHT_WITCH_VOTE });
  const sentTo = (outbox: Outbox, s: GameState) => planUpdates(s, outbox, 'HOST').map(m => `${m.seatId}:${m.type}`);

  const everyone = (t: string) => ['sA', 'sB', 'sC', 'sD'].map(id => `${id}:${t}`);

  it('in a secret step every accepted tap, whoever made it, reaches every phone once; a no-op reaches none', () => {
    const outbox: Outbox = new Map();
    let s = five();
    sentTo(outbox, s);
    s = processPlayerAction(s, 'sA', 'KILL_VOTE', { targetId: 'sC' });
    expect(sentTo(outbox, s)).toEqual(everyone('UPDATE_STATE')); // not just the Witch's phone
    s = processPlayerAction(s, 'sA', 'KILL_VOTE', { targetId: 'sD' });
    expect(sentTo(outbox, s)).toEqual(everyone('UPDATE_STATE'));
    const same = processPlayerAction(s, 'sA', 'KILL_VOTE', { targetId: 'sD' });
    expect(same).toBe(s); // re-sealing the same name changes nothing, for every role
    s = processPlayerAction(s, 'sC', 'NIGHT_CONFIRM', { fakeTargetId: 'sA' });
    expect(sentTo(outbox, s)).toEqual(everyone('UPDATE_STATE')); // a Townsperson's seal: the same fan-out
    expect(processPlayerAction(s, 'sC', 'NIGHT_CONFIRM', { fakeTargetId: 'sA' })).toBe(s);
    s = processPlayerAction(s, 'sC', 'NIGHT_CONFIRM', { fakeTargetId: 'sB' }); // "Seal sB instead"
    expect(sentTo(outbox, s)).toEqual(everyone('UPDATE_STATE'));
    s = advancePhase(s, GamePhase.NIGHT_WITCH_VOTE);
    sentTo(outbox, s);
    s = processPlayerAction(s, 'sB', 'GUARD_VOTE', { targetId: 'sC' });
    expect(sentTo(outbox, s)).toEqual(everyone('UPDATE_STATE'));
    expect(processPlayerAction(s, 'sB', 'GUARD_VOTE', { targetId: 'sC' })).toBe(s);
    s = processPlayerAction(s, 'sB', 'GUARD_VOTE', { targetId: 'sD' });
    expect(sentTo(outbox, s)).toEqual(everyone('UPDATE_STATE'));
    expect(sentTo(outbox, s)).toEqual([]); // nothing new: nothing sent
  });

  it('outside secret steps a phone is sent only what changed for it', () => {
    const outbox: Outbox = new Map();
    let s = { ...five(), phase: GamePhase.DAY };
    sentTo(outbox, s);
    s = processPlayerAction(s, 'sA', 'SHUFFLE_HAND', {});
    expect(sentTo(outbox, s).filter(m => m.endsWith('UPDATE_HAND'))).toEqual(['sA:UPDATE_HAND']);
  });

  it('a rebind always gets a fresh send; a WELCOME counts as sent', () => {
    const outbox: Outbox = new Map();
    const s = { ...five(), phase: GamePhase.DAY };
    expect(sentTo(outbox, s)).toHaveLength(8);
    expect(sentTo(outbox, s)).toEqual([]);
    const moved = { ...s, players: s.players.map(p => p.id === 'sC' ? { ...p, peerId: 'peer-new' } : p) };
    expect(sentTo(outbox, moved)).toEqual(['sC:UPDATE_STATE', 'sC:UPDATE_HAND']);
    const other = { ...s, players: s.players.map(p => p.id === 'sD' ? { ...p, peerId: 'peer-again' } : p) };
    markSent(outbox, other, 'sD', 'peer-again');
    expect(sentTo(outbox, other).filter(m => m.startsWith('sD'))).toEqual([]);
  });
});

describe('randomness (P7, P41)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('dealing, shuffles, ids, random picks and logs never touch Math.random', () => {
    const spy = vi.spyOn(Math, 'random');
    const players = ['a', 'b', 'c', 'd', 'e'].map(id => mkPlayer(id, []));
    const dealt = distributeCards(players);
    reshuffleHidden(dealt[0]);
    createLog('x');
    completeConspiracy(mkGame(dealt, { phase: GamePhase.CONSPIRACY }));
    const small = mkGame([mkPlayer('P1', [N, N, N], { isHost: true }), mkPlayer('P2', [N, N, N]), mkPlayer('G', [W, N, N], { isGhost: true })],
      { phase: GamePhase.SETUP, isSmallGameMode: true });
    advancePhase(small, GamePhase.SETUP);
    advancePhase({ ...small, phase: GamePhase.DAY }, GamePhase.DAY);
    peekGhost({ ...small, phase: GamePhase.DAY }, 'P2', 'G');
    makeSeatId(); makeToken(); makeNonce(); roomCode(); clientPeerId();
    expect(spy).not.toHaveBeenCalled();
    // Ids are 12 random characters, not a run of a predictable stream.
    const ids = dealt.flatMap(p => p.cards.map(c => c.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(id => /^[a-z0-9]{12}$/.test(id))).toBe(true);
  });

  it('room codes: 4 characters, no look-alikes (0/O, 1/I/L)', () => {
    for (let i = 0; i < 2000; i++) {
      const c = roomCode();
      expect(c).toMatch(/^[A-Z2-9]{4}$/);
      expect(c).not.toMatch(/[01OIL]/);
      for (const ch of c) expect(ROOM_CODE_ALPHABET).toContain(ch);
    }
  });

  it('randomInt is in range and roughly uniform; shuffles are permutations', () => {
    const counts = new Array(6).fill(0);
    for (let i = 0; i < 6000; i++) counts[randomInt(6)]++;
    for (const c of counts) expect(c).toBeGreaterThan(800);
    expect(secureShuffle([1, 2, 3, 4, 5]).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(randomId(5, 'ab')).toMatch(/^[ab]{5}$/);
  });

  it('PeerJS errors map to what the player is told', () => {
    expect(peerFromUnavailable('Could not connect to peer QQQQ')).toBe('QQQQ');
    expect(classifyPeerError({ type: 'peer-unavailable', message: 'Could not connect to peer AB3K' })).toEqual({ type: 'peer-unavailable', peer: 'AB3K' });
    expect(classifyPeerError({ type: 'network', message: 'Lost connection to server.' }).type).toBe('network');
    expect(classifyPeerError({ type: 'browser-incompatible' }).type).toBe('other');
  });
});

describe('ghost look (P22, T3)', () => {
  const small = () => mkGame([
    mkPlayer('P1', [N, N, N, N, N], { isHost: true, peerId: 'P1' }), mkPlayer('P2', [N, N, N, N, C]),
    mkPlayer('G1', [N, N, W, N, N], { isGhost: true, peerId: '' }), mkPlayer('G2', [N, N, N, N, N], { isGhost: true, peerId: '' }),
  ], { phase: GamePhase.DAY, isSmallGameMode: true });

  it('answers with the type only, reshuffles the ghost with fresh ids and logs the look, in one update', () => {
    const s = small();
    const before = s.players.find(p => p.id === 'G1')!.cards.map(c => c.id);
    const r = peekGhost(s, 'P2', 'G1');
    expect([N, W]).toContain(r.type);
    const after = r.state.players.find(p => p.id === 'G1')!.cards;
    expect(after.filter(c => before.includes(c.id))).toEqual([]);
    expect(after.map(c => c.type).sort()).toEqual([N, N, N, N, W].sort());
    expect(r.state.logs.at(-1)?.message).toMatch(/^P2 looks at one of G1’s cards/);
  });

  it('works for the host seat from the full state (the host screen never sees ghost types)', () => {
    const r = peekGhost(small(), 'P1', 'G1');
    expect(r.type).not.toBeNull();
  });

  it('refused outside the Day, for ghosts, the dead and non-ghost targets', () => {
    const s = small();
    expect(peekGhost({ ...s, phase: GamePhase.NIGHT_CONFESSION }, 'P2', 'G1')).toEqual({ state: { ...s, phase: GamePhase.NIGHT_CONFESSION }, type: null });
    expect(peekGhost(s, 'P2', 'P1').type).toBeNull();
    expect(peekGhost(s, 'G2', 'G1').type).toBeNull();
    expect(peekGhost(s, 'P2', 'G1').state).not.toBe(s);
    expect(processPlayerAction(s, 'P2', 'SHUFFLE_GHOST', { ghostId: 'G1' })).toBe(s);
  });
});
