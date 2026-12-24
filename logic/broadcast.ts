/**
 * Host fan-out: which phone gets which message after a state change.
 *
 * Traffic secrecy. Anyone near the table can see when each phone receives a message and how big
 * it is (radio frames show both, even without the Wi-Fi password). So:
 *  - Outside secret steps, a phone gets UPDATE_STATE (its redacted view) and UPDATE_HAND (its
 *    cards) only when that payload changed since the last one sent on the same connection.
 *  - In a secret step (the night steps and the Conspiracy) it is all or none: if any phone's
 *    payload changed, every bound phone, living or dead, gets one, its unchanged view re-sent if
 *    need be. Otherwise a coven vote would reach exactly the coven's phones (every Witch's view
 *    shows the votes), and a seal only the sealer's. Every accepted tap also bumps the public
 *    stepTick (logic/actionHandlers.ts), so a tap by any role changes every view.
 *  - Every payload goes out padded (logic/wire.ts) to one size per state, the largest any seat's
 *    payload needs rounded up to a bucket, so the size never depends on whose view it is.
 */

import { Card, GamePhase, GameState } from '../types';
import { redactStateFor } from './view';
import { byteLength, bucketUp, padJson, SMALL_BUCKET, STATE_BUCKET } from './wire';

export interface SentRecord { peerId: string; view: string; hand: string }
export type Outbox = Map<string, SentRecord>;

/** `wire` is the padded JSON payload to send ({ gameState } or { cards }). */
export type Outgoing =
  | { seatId: string; peerId: string; type: 'UPDATE_STATE'; gameState: GameState; wire: string }
  | { seatId: string; peerId: string; type: 'UPDATE_HAND'; cards: Card[]; wire: string };

/** Steps whose taps are secret: here fan-out is all or none. */
export const SECRET_STEPS = new Set<GamePhase>([
  GamePhase.NIGHT_INITIAL_WITCH, GamePhase.NIGHT_WITCH_VOTE, GamePhase.NIGHT_CONSTABLE,
  GamePhase.NIGHT_CONFESSION, GamePhase.CONSPIRACY,
]);

/** Players the host sends to: real, non-host seats bound to a connection. */
export const recipients = (state: GameState, hostSeatId: string) =>
  state.players.filter(p => !p.isGhost && !p.isHost && p.id !== hostSeatId && !!p.peerId);

/** Serialised payloads for one seat (used for both the plan and WELCOME bookkeeping). */
export const payloadsFor = (state: GameState, seatId: string) => {
  const view = redactStateFor(state, seatId);
  const cards = state.players.find(p => p.id === seatId)?.cards ?? [];
  return { view, cards, viewJson: JSON.stringify(view), handJson: JSON.stringify(cards) };
};

/**
 * Padded sizes for `state`: the largest payload any real seat could be sent, rounded up to a
 * bucket. Taken over every seat (bound or not, the host's included), so it depends on the state,
 * never on who is connected or whose payload it is.
 */
export function wireSizes(state: GameState) {
  let view = 0, hand = 0;
  for (const p of state.players) {
    if (p.isGhost) continue;
    const { viewJson, handJson } = payloadsFor(state, p.id);
    view = Math.max(view, byteLength(viewJson));
    hand = Math.max(hand, byteLength(handJson));
  }
  // JSON of { gameState: <view> } / { cards: <hand> } adds the key and braces.
  return {
    state: bucketUp(view + 32, STATE_BUCKET),
    hand: bucketUp(hand + 32, SMALL_BUCKET),
    // WELCOME also carries the seat id and, the first time, the rejoin token.
    welcome: bucketUp(view + 512, STATE_BUCKET),
  };
}

/** Padded WELCOME + UPDATE_HAND payloads for a (re)joining seat. */
export function welcomeWires(state: GameState, seatId: string, token?: string) {
  const sizes = wireSizes(state);
  const { view, cards } = payloadsFor(state, seatId);
  return {
    welcome: padJson({ gameState: view, playerId: seatId, ...(token ? { token } : {}) }, sizes.welcome, STATE_BUCKET),
    hand: padJson({ cards }, sizes.hand, SMALL_BUCKET),
  };
}

/** Record that `seatId` was just sent this state over `peerId` (e.g. in a WELCOME). */
export function markSent(outbox: Outbox, state: GameState, seatId: string, peerId: string) {
  const p = payloadsFor(state, seatId);
  outbox.set(seatId, { peerId, view: p.viewJson, hand: p.handJson });
}

/**
 * The messages to send for `state`, given what was sent before. Mutates `outbox` to the new
 * record. Seats that are no longer bound are forgotten, so a later rebind always gets a fresh send.
 */
export function planUpdates(state: GameState, outbox: Outbox, hostSeatId: string): Outgoing[] {
  const live = new Set<string>();
  const rows = recipients(state, hostSeatId).map(p => {
    live.add(p.id);
    const prev = outbox.get(p.id);
    const fresh = !prev || prev.peerId !== p.peerId;
    const pl = payloadsFor(state, p.id);
    return { p, pl, sendView: fresh || prev!.view !== pl.viewJson, sendHand: fresh || prev!.hand !== pl.handJson };
  });
  if (SECRET_STEPS.has(state.phase)) {
    const anyView = rows.some(r => r.sendView), anyHand = rows.some(r => r.sendHand);
    for (const r of rows) { r.sendView ||= anyView; r.sendHand ||= anyHand; }
  }
  const out: Outgoing[] = [];
  const sizes = rows.some(r => r.sendView || r.sendHand) ? wireSizes(state) : null;
  for (const { p, pl, sendView, sendHand } of rows) {
    if (sendView) out.push({ seatId: p.id, peerId: p.peerId, type: 'UPDATE_STATE', gameState: pl.view, wire: padJson({ gameState: pl.view }, sizes!.state, STATE_BUCKET) });
    if (sendHand) out.push({ seatId: p.id, peerId: p.peerId, type: 'UPDATE_HAND', cards: pl.cards, wire: padJson({ cards: pl.cards }, sizes!.hand, SMALL_BUCKET) });
    outbox.set(p.id, { peerId: p.peerId, view: pl.viewJson, hand: pl.handJson });
  }
  for (const id of Array.from(outbox.keys())) if (!live.has(id)) outbox.delete(id);
  return out;
}
