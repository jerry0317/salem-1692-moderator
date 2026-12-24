/**
 * Game Over copy must agree with itself. The town wins on the last Witch CARD turned up (R10.1, R12.8),
 * and the witch team is everyone who ever held one (R8.4). So a witch who passed her card on in a
 * Conspiracy can live to the end unexposed: the headline must talk about cards, and her row must say
 * she passed the card on, never "found out" or a bare "never found out" under a line saying
 * every witch was found.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GameOver } from '../screens/GameOver';
import { CardType, GamePhase, GameState, Player } from '../types';
import { INITIAL_GAME_STATE } from '../constants';
import { processPlayerAction } from '../logic/actionHandlers';
import { completeConspiracy } from '../logic/rules';
import { redactStateFor } from '../logic/view';

const N = CardType.NOT_A_WITCH, W = CardType.WITCH;
const mkPlayer = (id: string, types: CardType[], extra: Partial<Player> = {}): Player => ({
  id, name: id, peerId: id, isHost: false, isDead: false, hasBlackCat: false,
  cards: types.map((t, i) => ({ id: `${id}${i}`, type: t, isRevealed: false })),
  hasRevealedWitch: types.includes(W), immune: false, ...extra,
});
const mkGame = (players: Player[], extra: Partial<GameState> = {}): GameState => ({
  ...INITIAL_GAME_STATE, roomId: 'ROOM', phase: GamePhase.DAY, players, turnCounter: 3, ...extra,
});
const get = (s: GameState, id: string) => s.players.find(p => p.id === id)!;
/** Hidden cards get new ids when a Conspiracy reshuffles them, so find them by type. */
const hiddenOf = (s: GameState, id: string, type: CardType) => get(s, id).cards.find(c => c.type === type && !c.isRevealed)!.id;
const act = (s: GameState, who: string, action: string, data: any = {}) => processPlayerAction(s, who, action, data);
const accuse = (s: GameState, by: string, target: string, cardId: string) => {
  s = act(s, by, 'ACCUSE_START', { targetId: target });
  s = act(s, target, 'ACCUSE_ACCEPT');
  return act(s, by, 'ACCUSE_REVEAL', { cardId });
};
/** Text of the page, tags stripped, one space between pieces. */
const textOf = (s: GameState, viewer: string) =>
  renderToStaticMarkup(<GameOver gameState={redactStateFor(s, viewer)} showConfetti={false} isHost />)
    .replace(/<style>[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('Game Over after a Conspiracy moved the Witch card', () => {
  it('4+ players: the passer lives unexposed, the new holder is hanged, town wins; headline and rows agree', () => {
    // Two Witch cards: E's is turned up at trial first; then B (on A's right) takes A's in the Conspiracy.
    let s = mkGame([mkPlayer('H', [N, N, N], { isHost: true }), mkPlayer('A', [W, N, N]), mkPlayer('B', [N, N, N]), mkPlayer('D', [N, N, N]), mkPlayer('E', [W, N, N])]);
    s = accuse(s, 'H', 'E', 'E0');
    expect(get(s, 'E').isDead).toBe(true);
    expect(s.phase).toBe(GamePhase.DAY);
    s = completeConspiracy({ ...s, phase: GamePhase.CONSPIRACY, conspiracySelections: [{ playerId: 'B', selectedCardId: 'A0' }] });
    expect(get(s, 'A').cards.some(c => c.type === W)).toBe(false);
    expect(get(s, 'A').hasRevealedWitch).toBe(true);
    s = accuse(s, 'H', 'B', hiddenOf(s, 'B', W));
    expect(s.phase).toBe(GamePhase.GAME_OVER);
    expect(s.winner).toBe('TOWN_WIN');
    expect(get(s, 'A').isDead).toBe(false);

    for (const viewer of ['H', 'A', 'B', 'D']) {
      const t = textOf(s, viewer);
      expect(t).toContain('The town wins.');
      expect(t).toContain('Every Witch card was turned up by the third day.');
      expect(t).not.toMatch(/every witch was found out/i);
      expect(t).toMatch(/ A passed the Witch card on, never found out /);
      expect(t).toMatch(/ B found out, hanged at trial /);
      expect(t).toMatch(/ E found out, hanged at trial /);
      // No row says a bare "never found out": that would contradict a town win.
      expect(t.replace(/passed the Witch card on, never found out/g, '')).not.toContain('never found out');
    }
  });

  it('a passer who later died reads "passed the Witch card on, <how>"', () => {
    let s = mkGame([mkPlayer('H', [N, N, N], { isHost: true }), mkPlayer('A', [W]), mkPlayer('B', [N, N, N]), mkPlayer('D', [N, N, N]), mkPlayer('E', [N, N, N])]);
    s = completeConspiracy({ ...s, phase: GamePhase.CONSPIRACY, conspiracySelections: [{ playerId: 'B', selectedCardId: 'A0' }] });
    // A gave her only Tryal away and took one of H's: accusing it eliminates her (R9.1a) without ending the game.
    expect(get(s, 'A').cards.length).toBe(1);
    s = accuse(s, 'H', 'A', hiddenOf(s, 'A', N));
    expect(get(s, 'A').isDead).toBe(true);
    expect(s.phase).not.toBe(GamePhase.GAME_OVER);
    s = accuse(s, 'H', 'B', hiddenOf(s, 'B', W));
    expect(s.winner).toBe('TOWN_WIN');
    const t = textOf(s, 'H');
    expect(t).toContain('The Witch card was turned up on the third day.');
    expect(t).toMatch(/ A passed the Witch card on, hanged at trial /);
    expect(t).not.toMatch(/ A found out/);
  });

  it('2-3 players: the one Witch card shown in other hands; headline says "The Witch card"', () => {
    let s = mkGame([
      mkPlayer('P1', [W, N, N, N, N], { isHost: true }), mkPlayer('P2', [N, N, N, N, N]), mkPlayer('P3', [N, N, N, N, N]),
      mkPlayer('G', [N, N, N, N, N], { isGhost: true, name: 'Ghost' }),
    ], { isSmallGameMode: true });
    // P2 (on P1's right) takes P1's Witch card.
    s = completeConspiracy({ ...s, phase: GamePhase.CONSPIRACY, conspiracySelections: [{ playerId: 'P2', selectedCardId: 'P10' }] });
    expect(s.phase).toBe(GamePhase.DAY);
    s = accuse(s, 'P3', 'P2', hiddenOf(s, 'P2', W));
    expect(s.winner).toBe('TOWN_WIN');
    expect(get(s, 'P2').isDead).toBe(false); // R12.8: shown, not eliminated
    const t = textOf(s, 'P3');
    expect(t).toContain('The Witch card was turned up on the third day.');
    expect(t).toMatch(/ P1 passed the Witch card on, never found out /);
    expect(t).toMatch(/ P2 found out /);
  });

  it('a witch win still says "never found out" for a hidden Witch card', () => {
    const s = mkGame([mkPlayer('H', [N, N], { isHost: true, isDead: true, deathCause: 'night' }), mkPlayer('A', [W, N])],
      { phase: GamePhase.GAME_OVER, winner: 'WITCH_WIN' });
    const t = textOf(s, 'A');
    expect(t).toContain('The witches have taken Salem.');
    expect(t).toMatch(/ A never found out /);
  });
});
