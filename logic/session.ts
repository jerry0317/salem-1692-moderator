/**
 * Host-side seat ownership and private answers (pure; App applies the results and sends messages).
 *
 * Seats and connections are separate things:
 *  - A seat id (players[].id) is a random id chosen by the host. It is not a PeerJS id, so seeing
 *    it in the view does not let anyone register it on the signalling server.
 *  - players[].peerId is the PeerJS connection currently bound to the seat. It is host-only (the
 *    view blanks it) and is set only after the connection proved itself: a JOIN while in the lobby
 *    (new seat), or the seat handshake below.
 *  - A new connection that arrives under a peer id already bound to a seat unbinds that seat
 *    first (unbindConnection), so a squatter who registers a sleeping phone's peer id receives
 *    nothing until it completes the handshake, which it cannot do without the seat token.
 *
 * Seat handshake (rejoin), so the token itself never crosses the wire after the first WELCOME and
 * the client can tell the real host from someone squatting on the room code:
 *   client -> REJOIN_HELLO { playerId, nonce: nc }
 *   host   -> REJOIN_CHALLENGE { nonce: nh, proof: HMAC(token, host|seat|nc|nh) }
 *   client    checks the host proof (only the real host knows the token), then
 *   client -> REJOIN { playerId, proof: HMAC(token, seat|seat|nc|nh) }
 *   host      checks the seat proof, binds the connection, sends WELCOME.
 */

import { Card, CardType, GamePhase, GameState, MAX_PLAYERS, Player } from '../types';
import { randomHex, randomId, randomInt } from './random';
import { hmacHex, safeEqual } from './hmac';
import { cloneState, createLog, reshuffleHidden, getFrameChooserId, conspiracyPickers, completeConspiracy } from './rules';

/** Random secret issued to each player in their first WELCOME; required to reclaim the seat. */
export const makeToken = (): string => randomHex(16);
/** Random seat id for a new player (never a PeerJS id). */
export const makeSeatId = (): string => `s${randomId(11)}`;
/** Random nonce for the seat handshake. */
export const makeNonce = (): string => randomHex(16);

export const hostProof = (token: string, seatId: string, clientNonce: string, hostNonce: string) =>
  hmacHex(token, `host|${seatId}|${clientNonce}|${hostNonce}`);
export const seatProof = (token: string, seatId: string, clientNonce: string, hostNonce: string) =>
  hmacHex(token, `seat|${seatId}|${clientNonce}|${hostNonce}`);
export const proofMatches = safeEqual;

export type RefusalCode = 'name' | 'name-taken' | 'full' | 'started' | 'unknown-seat' | 'bad-proof';

export interface SeatResult {
  state: GameState;
  /** Seat that should now receive a WELCOME on this connection. */
  welcome?: { seatId: string; token?: string };
  error?: { code: RefusalCode; message: string };
}

const refuse = (state: GameState, code: RefusalCode, message: string): SeatResult => ({ state, error: { code, message } });

/** The seat currently bound to a connection (never a ghost). */
export const seatOfConnection = (state: GameState, connId: string): Player | undefined =>
  connId ? state.players.find(p => p.peerId === connId && !p.isGhost) : undefined;

/**
 * JOIN: a new seat, only while in the lobby. A connection that already owns a seat (a repeated
 * JOIN on the same, already proven connection) just gets its WELCOME again. JOIN never hands
 * over an existing seat to a new connection.
 */
export function hostJoin(state: GameState, connId: string, rawName: unknown, seatId: string, token: string): SeatResult {
  const mine = seatOfConnection(state, connId);
  if (mine) return { state, welcome: { seatId: mine.id, token: state.playerTokens?.[mine.id] } };
  const name = String(rawName ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);
  if (state.phase !== GamePhase.LOBBY) {
    // Mid-game, only a seat the host reopened can be taken, by a JOIN under that seat's name.
    const seat = name ? state.players.find(p =>
      (state.reopenedSeats || []).includes(p.id) && p.isDisconnected && !p.isHost && !p.isGhost &&
      p.name.toLowerCase() === name.toLowerCase()) : undefined;
    if (!seat) {
      return refuse(state, 'started', 'This game has already started. Reopen the game on the phone you joined with. If that seat was lost, ask the host to let you back in, then join again with the same name.');
    }
    return {
      state: {
        ...state,
        players: state.players.map(p => {
          if (p.id === seat.id) return { ...p, peerId: connId, isDisconnected: false };
          if (p.peerId === connId) return { ...p, peerId: '', isDisconnected: true };
          return p;
        }),
        // A fresh token: whatever the old phone held no longer opens this seat.
        playerTokens: { ...(state.playerTokens || {}), [seat.id]: token },
        reopenedSeats: (state.reopenedSeats || []).filter(id => id !== seat.id),
        logs: [...state.logs, createLog(`${seat.name} took their seat again.`)],
      },
      welcome: { seatId: seat.id, token },
    };
  }
  if (!name) return refuse(state, 'name', 'Please write your name first.');
  if (state.players.some(p => p.name.toLowerCase() === name.toLowerCase())) {
    return refuse(state, 'name-taken', `Someone at this table is already called ${name}. Add an initial or use a nickname.`);
  }
  if (state.players.length >= MAX_PLAYERS) {
    return refuse(state, 'full', `This room is full. The game is for at most ${MAX_PLAYERS} players.`);
  }
  const player: Player = {
    id: seatId, name, peerId: connId, isHost: false, isDead: false, hasBlackCat: false,
    cards: [], hasRevealedWitch: false, immune: false, isDisconnected: false,
  };
  return {
    state: {
      ...state,
      players: [...state.players, player],
      playerTokens: { ...(state.playerTokens || {}), [seatId]: token },
      logs: [...state.logs, createLog(`${name} joined.`)],
    },
    welcome: { seatId, token },
  };
}

/**
 * Host only: reopen an offline seat (a player who tapped Leave by mistake, or whose phone or
 * browser lost the game). The next mid-game JOIN with that seat's exact name takes it over.
 * Calling it again closes the seat.
 */
export function hostToggleReopen(state: GameState, seatId: string): GameState {
  const open = state.reopenedSeats || [];
  if (open.includes(seatId)) return { ...state, reopenedSeats: open.filter(id => id !== seatId) };
  const seat = state.players.find(p => p.id === seatId && !p.isHost && !p.isGhost && p.isDisconnected);
  if (!seat) return state;
  return { ...state, reopenedSeats: [...open, seat.id] };
}

/** A seat that can be reclaimed with the handshake: a real, non-host seat with a token. */
const claimable = (state: GameState, seatId: unknown): { seat: Player; token: string } | null => {
  if (typeof seatId !== 'string' || !seatId) return null;
  const seat = state.players.find(p => p.id === seatId && !p.isGhost && !p.isHost);
  const token = seat ? state.playerTokens?.[seat.id] : undefined;
  return seat && token ? { seat, token } : null;
};

export interface PendingChallenge { seatId: string; clientNonce: string; hostNonce: string }

/** REJOIN_HELLO: answer with a challenge carrying the host's proof, or refuse. */
export function hostRejoinHello(state: GameState, seatId: unknown, clientNonce: unknown, hostNonce: string):
  { challenge?: { pending: PendingChallenge; proof: string }; error?: SeatResult['error'] } {
  const c = claimable(state, seatId);
  if (!c || typeof clientNonce !== 'string' || clientNonce.length < 16 || clientNonce.length > 128) {
    return { error: { code: 'unknown-seat', message: 'This room has no seat for you. If the host started a new room, join it again.' } };
  }
  const pending = { seatId: c.seat.id, clientNonce, hostNonce };
  return { challenge: { pending, proof: hostProof(c.token, c.seat.id, clientNonce, hostNonce) } };
}

/** REJOIN: check the seat proof for the pending challenge on this connection, then bind the seat. */
export function hostRejoinFinish(state: GameState, connId: string, pending: PendingChallenge | undefined, proof: unknown): SeatResult {
  const c = pending ? claimable(state, pending.seatId) : null;
  if (!pending || !c || typeof proof !== 'string' ||
      !proofMatches(proof, seatProof(c.token, pending.seatId, pending.clientNonce, pending.hostNonce))) {
    return refuse(state, 'bad-proof', 'Could not confirm your seat. Reopen the game on the phone you joined with.');
  }
  // No log line: connection comings and goings are shown as the seat's "offline" mark, not in the record.
  return {
    state: {
      ...state,
      players: state.players.map(p => {
        if (p.id === c.seat.id) return { ...p, peerId: connId, isDisconnected: false };
        // One connection, one seat.
        if (p.peerId === connId) return { ...p, peerId: '', isDisconnected: true };
        return p;
      }),
    },
    welcome: { seatId: c.seat.id },
  };
}

/**
 * A connection under `connId` has just opened. Whatever seat that peer id was bound to is
 * unbound until the new connection proves itself (JOIN in the lobby or the seat handshake).
 * Returns the same state when nothing was bound.
 */
export function unbindConnection(state: GameState, connId: string): GameState {
  if (!state.players.some(p => p.peerId === connId && !p.isHost)) return state;
  return {
    ...state,
    players: state.players.map(p => (p.peerId === connId && !p.isHost) ? { ...p, peerId: '', isDisconnected: true } : p),
  };
}

/**
 * The connection `connId` closed. Marks its seat offline, hands a pending 2-3p frame choice to
 * someone who is still here, and finishes a Conspiracy that was only waiting for that player.
 */
export function hostDisconnect(state: GameState, connId: string): GameState {
  const seat = seatOfConnection(state, connId);
  if (!seat || seat.isHost) return state;
  return markSeatOffline(state, seat.id);
}

/**
 * After a host reload (restoreHostState) every phone's seat is unbound but still counted as
 * present, so the night gates wait for it to come back. Once the phones have had SILENCE_MS to
 * reclaim their seats, any seat still unclaimed is marked offline like a dropped phone (the gates
 * stop waiting; the phone can still reclaim it later).
 */
export function expireUnclaimedSeats(state: GameState): GameState {
  let s = state;
  for (const p of state.players) {
    if (!p.isHost && !p.isGhost && !p.peerId && !p.isDisconnected) s = markSeatOffline(s, p.id);
  }
  return s;
}

/** Mark a seat offline and settle anything that was waiting only for it. */
function markSeatOffline(state: GameState, seatId: string): GameState {
  let s: GameState = {
    ...state,
    players: state.players.map(p => p.id === seatId ? { ...p, isDisconnected: true, peerId: '' } : p),
  };
  const sel = s.nightDamageSelection;
  if (s.phase === GamePhase.NIGHT_RESOLUTION && sel && sel.chooserId === seatId) {
    const chooserId = getFrameChooserId(s.players, sel.targetId);
    if (chooserId && chooserId !== sel.chooserId) {
      const chooser = s.players.find(p => p.id === chooserId);
      s = { ...s, nightDamageSelection: { ...sel, chooserId }, logs: [...s.logs, createLog(`${chooser?.name ?? 'Someone'} chooses the cards instead.`)] };
    }
  }
  if (s.phase === GamePhase.CONSPIRACY) {
    const waiting = conspiracyPickers(s).filter(p => !p.isDisconnected && !s.conspiracySelections.some(x => x.playerId === p.id));
    const anyPicked = s.conspiracySelections.length > 0;
    if (waiting.length === 0 && anyPicked) s = completeConspiracy(cloneState(s));
  }
  return s;
}

/**
 * 2-3p "look at a ghost's Tryal" (R12.2), for a living real player during the Day.
 * One host update does all of it: pick a random face-down card of the ghost, tell only the asker
 * its type (no id), shuffle the ghost's face-down cards with fresh ids (so the answer cannot be
 * matched to a card later), and log the look publicly (the table sees every look, as it would
 * see someone spend their turn on it). Returns the input state and no card when not allowed.
 */
export function peekGhost(state: GameState, viewerId: string, ghostId: unknown): { state: GameState; type: CardType | null } {
  if (!state.isSmallGameMode || state.phase !== GamePhase.DAY) return { state, type: null };
  const viewer = state.players.find(p => p.id === viewerId && !p.isGhost && !p.isDead);
  const ghost = state.players.find(p => p.id === ghostId && p.isGhost && !p.isDead);
  if (!viewer || !ghost) return { state, type: null };
  const hidden = ghost.cards.filter(c => !c.isRevealed);
  if (hidden.length === 0) return { state, type: null };
  const type = hidden[randomInt(hidden.length)].type;
  const s = cloneState(state);
  const g = s.players.find(p => p.id === ghost.id)!;
  g.cards = reshuffleHidden(g);
  s.logs.push(createLog(`${viewer.name} looks at one of ${ghost.name}’s cards, then shuffles them.`));
  return { state: s, type };
}

/**
 * Old local helper kept for callers that only need a card to show. It never returns the real id.
 * Prefer peekGhost, which also reshuffles and logs.
 */
export const peekGhostCard = (state: GameState, viewerId: string, ghostId: string): Card | null => {
  const r = peekGhost(state, viewerId, ghostId);
  return r.type ? { id: '', type: r.type, isRevealed: false } : null;
};

/** LEAVE from a bound connection: in the lobby the seat goes away, later it is only marked offline. */
export function hostLeave(state: GameState, connId: string): GameState {
  const leaver = seatOfConnection(state, connId);
  if (!leaver || leaver.isHost) return state;
  if (state.phase === GamePhase.LOBBY) {
    const tokens = { ...(state.playerTokens || {}) };
    delete tokens[leaver.id];
    return {
      ...state,
      players: state.players.filter(p => p.id !== leaver.id),
      playerTokens: tokens,
      logs: [...state.logs, createLog(`${leaver.name} left.`)],
    };
  }
  return {
    ...state,
    players: state.players.map(p => p.id === leaver.id ? { ...p, isDisconnected: true, peerId: '' } : p),
    logs: [...state.logs, createLog(`${leaver.name} left the game.`)],
  };
}

/**
 * A reloaded host restores its saved game. Nobody is connected to the new page yet, so every
 * other seat is unbound until its phone completes the handshake again. Seats keep their online
 * mark, so the night gates keep waiting for them (their phones retry on their own) rather than
 * letting the host skip their seal; the host's timed override covers a phone that never returns.
 */
export function restoreHostState(saved: GameState, roomId: string): GameState {
  return {
    ...saved,
    roomId,
    players: saved.players.map(p => p.isHost
      ? { ...p, peerId: roomId, isDisconnected: false }
      : p.isGhost ? p : { ...p, peerId: '' }),
  };
}
