/**
 * The public record and rule edge cases: log copy (P18), cause of death (P68), Dawn without
 * agreement (P55), a dead night target (T5), the multi-Witch reading after a Conspiracy (P57).
 */
import { describe, it, expect } from 'vitest';
import { CardType, GamePhase, GameState, Player } from '../types';
import { INITIAL_GAME_STATE, NIGHT_KILL_MESSAGES, WITCH_FOUND_MESSAGES, ALL_CARDS_REVEALED_MESSAGES } from '../constants';
import { processPlayerAction } from '../logic/actionHandlers';
import { advancePhase, resolveNight, applyNightDamage } from '../logic/phaseTransitions';
import { completeConspiracy } from '../logic/rules';

const N = CardType.NOT_A_WITCH, W = CardType.WITCH, C = CardType.CONSTABLE;
const mkPlayer = (id: string, types: CardType[], extra: Partial<Player> = {}): Player => ({
  id, name: id, peerId: id, isHost: false, isDead: false, hasBlackCat: false,
  cards: types.map((t, i) => ({ id: `${id}${i}`, type: t, isRevealed: false })),
  hasRevealedWitch: types.includes(W), immune: false, ...extra,
});
const mkGame = (players: Player[], extra: Partial<GameState> = {}): GameState => ({
  ...INITIAL_GAME_STATE, roomId: 'ROOM', phase: GamePhase.DAY, players, turnCounter: 1, ...extra,
});
const get = (s: GameState, id: string) => s.players.find(p => p.id === id)!;
const act = (s: GameState, who: string, action: string, data: any = {}) => processPlayerAction(s, who, action, data);
const accuse = (s: GameState, by: string, target: string, cardId: string) => {
  s = act(s, by, 'ACCUSE_START', { targetId: target });
  s = act(s, target, 'ACCUSE_ACCEPT');
  return act(s, by, 'ACCUSE_REVEAL', { cardId });
};

/** Plain record copy: no enum names, no shouting, no "card(s)", no exclamation marks. */
const expectPlain = (lines: string[]) => {
  for (const m of lines) {
    expect(m, m).not.toMatch(/[A-Z]{2,}_[A-Z]/);
    expect(m, m).not.toMatch(/\b(WITCH|CONSTABLE|NOT A WITCH)\b/);
    expect(m, m).not.toContain('!');
    expect(m, m).not.toContain('(s)');
  }
};

describe('public record copy (P18)', () => {
  it('message pools are plain', () => {
    const pools = [...NIGHT_KILL_MESSAGES, ...WITCH_FOUND_MESSAGES, ...ALL_CARDS_REVEALED_MESSAGES];
    expectPlain(pools);
    // Exactly one {name} each (Game Over's old matcher replaced only the first).
    for (const t of pools) expect(t.split('{name}').length, t).toBe(2);
  });

  it('a played-out game writes only plain lines, with card names spelled out', () => {
    let s = mkGame([mkPlayer('Hope', [N, N], { isHost: true }), mkPlayer('Mercy', [W, N]), mkPlayer('Silas', [C, N]), mkPlayer('Ezra', [N, N]), mkPlayer('Ruth', [N, N, N])],
      { phase: GamePhase.SETUP });
    s = advancePhase(s, GamePhase.SETUP);
    s = act(s, 'Mercy', 'BLACK_CAT', { targetId: 'Ezra' });
    s = advancePhase(s, GamePhase.NIGHT_INITIAL_WITCH);
    s = accuse(s, 'Hope', 'Ezra', 'Ezra0');
    expect(s.logs.map(l => l.message)).toContain('Ezra turns a card: Not a Witch.');
    s = act(s, 'Hope', 'TRIGGER_CONSPIRACY');
    s = advancePhase(s, GamePhase.CONSPIRACY);
    s = advancePhase(s, GamePhase.DAY);
    s = act(s, 'Mercy', 'KILL_VOTE', { targetId: 'Ruth' });
    s = advancePhase(s, GamePhase.NIGHT_WITCH_VOTE);
    if (s.phase === GamePhase.NIGHT_CONSTABLE) s = advancePhase(s, GamePhase.NIGHT_CONSTABLE);
    const ruthCard = get(s, 'Ruth').cards.find(c => !c.isRevealed)!;
    s = act(s, 'Ruth', 'SELF_REVEAL', { cardId: ruthCard.id });
    s = advancePhase(s, GamePhase.NIGHT_CONFESSION);
    s = resolveNight(s, true);
    expectPlain(s.logs.map(l => l.message));
    expect(s.logs.some(l => /confesses and turns a card: Not a Witch\./.test(l.message))).toBe(true);
  });

  it('a 2-3p frame names both cards in words', () => {
    const ps = [mkPlayer('P1', [N, N, C, N, N], { isHost: true }), mkPlayer('G1', [W, N, N, N, N], { isGhost: true }), mkPlayer('P2', [N, N, N, N, N]), mkPlayer('G2', [N, N, N, N, N], { isGhost: true })];
    let s = resolveNight(mkGame(ps, { phase: GamePhase.NIGHT_RESOLUTION, isSmallGameMode: true, nightKillTargetId: 'P1' }), true);
    s = applyNightDamage(s, ['P10', 'P12']);
    const last = s.logs.at(-1)!.message;
    expect(last).toBe('P1 was framed in the night and turns two cards: Not a Witch and Constable.');
    expect(s.logs.map(l => l.message)).toContain('P1 is framed in the night. P2 chooses which two of their cards are turned.');
    expectPlain(s.logs.map(l => l.message));
  });
});

describe('cause of death is recorded, not read back from log text (P68)', () => {
  it('trial, night and confession', () => {
    const base = () => mkGame([mkPlayer('H', [N, N], { isHost: true }), mkPlayer('A', [W, N]), mkPlayer('B', [N]), mkPlayer('D', [N, N]), mkPlayer('E', [N, N])]);
    const tried = accuse(base(), 'H', 'B', 'B0');
    expect(get(tried, 'B').deathCause).toBe('trial');

    let night = { ...base(), phase: GamePhase.NIGHT_RESOLUTION, nightKillTargetId: 'D' };
    night = resolveNight(night, true);
    expect(get(night, 'D').deathCause).toBe('night');

    const conf = act({ ...base(), phase: GamePhase.NIGHT_CONFESSION }, 'B', 'SELF_REVEAL', { cardId: 'B0' });
    expect(get(conf, 'B').isDead).toBe(true);
    expect(get(conf, 'B').deathCause).toBe('confession');
    // The confession's death line is not one of the trial pools (an old Game Over read those as "hanged").
    const pools = new Set([...WITCH_FOUND_MESSAGES, ...ALL_CARDS_REVEALED_MESSAGES].map(t => t.replace('{name}', 'B')));
    expect(conf.logs.some(l => pools.has(l.message))).toBe(false);
  });
});

describe('Dawn always places the Black Cat (R2.7, P55)', () => {
  const six = () => mkGame(['H', 'A', 'B', 'D', 'E', 'F'].map(id => mkPlayer(id, [id === 'A' || id === 'B' ? W : N, N], { isHost: id === 'H' })),
    { phase: GamePhase.NIGHT_INITIAL_WITCH });
  it('witches who sealed different names: the cat goes to one of those names, by lot', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      let s = act(act(six(), 'A', 'BLACK_CAT', { targetId: 'D' }), 'B', 'BLACK_CAT', { targetId: 'E' });
      expect(s.players.some(p => p.hasBlackCat)).toBe(false);
      s = advancePhase(s, GamePhase.NIGHT_INITIAL_WITCH);
      const holders = s.players.filter(p => p.hasBlackCat).map(p => p.id);
      expect(holders).toHaveLength(1);
      seen.add(holders[0]);
    }
    expect([...seen].sort()).toEqual(['D', 'E']);
  });
  it('agreement is kept as is; no Witch vote at all still places a cat on a living seat', () => {
    let s = act(act(six(), 'A', 'BLACK_CAT', { targetId: 'F' }), 'B', 'BLACK_CAT', { targetId: 'F' });
    expect(get(advancePhase(s, GamePhase.NIGHT_INITIAL_WITCH), 'F').hasBlackCat).toBe(true);
    s = advancePhase(six(), GamePhase.NIGHT_INITIAL_WITCH);
    expect(s.players.filter(p => p.hasBlackCat && !p.isDead)).toHaveLength(1);
  });
});

describe('Night resolution with a target who died confessing (T5)', () => {
  it('logs that they had already gone, never that they survived', () => {
    let s = mkGame([mkPlayer('H', [N, N], { isHost: true }), mkPlayer('A', [W, N]), mkPlayer('B', [N]), mkPlayer('D', [N, N]), mkPlayer('E', [N, N])],
      { phase: GamePhase.NIGHT_CONFESSION, nightKillTargetId: 'B' });
    s = act(s, 'B', 'SELF_REVEAL', { cardId: 'B0' });
    s = advancePhase(s, GamePhase.NIGHT_CONFESSION);
    s = resolveNight(s, true);
    const msgs = s.logs.map(l => l.message);
    expect(msgs.at(-1)).toMatch(/already confessed and gone/);
    expect(msgs.some(m => /lives to see the morning|survived/.test(m))).toBe(false);
  });
});

describe('a multi-Witch survivor who passes their other Witch card on stays in (P57, event reading)', () => {
  it('R5.4 is judged when the card is revealed; a later Conspiracy does not eliminate them', () => {
    let s = mkGame([mkPlayer('H', [N, N, N], { isHost: true }), mkPlayer('A', [W, W, N]), mkPlayer('B', [N, N, N]), mkPlayer('D', [N, N, N]), mkPlayer('E', [N, N, N]), mkPlayer('F', [N, N, N])]);
    s = accuse(s, 'H', 'A', 'A0');
    expect(get(s, 'A').isDead).toBe(false);
    // B (right of A) takes A's other Witch card.
    s = completeConspiracy({ ...s, phase: GamePhase.CONSPIRACY, conspiracySelections: [{ playerId: 'B', selectedCardId: 'A1' }] });
    expect(get(s, 'A').cards.some(c => c.type === W && !c.isRevealed)).toBe(false);
    expect(get(s, 'A').isDead).toBe(false);
    expect(get(s, 'B').hasRevealedWitch).toBe(true);
  });
});
