/**
 * Night screen.
 * 1. The night gate (nightWaiting in logic/rules.ts): the host may move on once every connected, living,
 *    real player has chosen. It must check membership, never compare counts with nightConfirmations.
 * 2. Secrecy: in a secret step every phone renders the same screen (same rows, same band button),
 *    whatever its role. Rendered from each viewer's redacted view, as App does.
 */
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Night } from '../screens/Night';
import { Card, CardType, GamePhase, GameState, Player } from '../types';
import { INITIAL_GAME_STATE } from '../constants';
import { processPlayerAction } from '../logic/actionHandlers';
import { advancePhase } from '../logic/phaseTransitions';
import { redactStateFor } from '../logic/view';
import { nightWaiting } from '../logic/rules';
const nightWaitingFor = (s: GameState) => nightWaiting(s).length;

let n = 0;
const card = (type: CardType, isRevealed = false): Card => ({ id: `g${n++}`, type, isRevealed });
const N = CardType.NOT_A_WITCH, W = CardType.WITCH;
const player = (id: string, types: CardType[], extra: Partial<Player> = {}): Player => ({
  id, name: id, peerId: id, isHost: false, isDead: false, hasBlackCat: false,
  cards: types.map(t => card(t)), hasRevealedWitch: types.includes(W), immune: false, ...extra,
});
const confession = (players: Player[]): GameState => ({
  ...INITIAL_GAME_STATE, roomId: 'ROOM', phase: GamePhase.NIGHT_CONFESSION, players, nightConfirmations: [],
});
const act = (s: GameState, id: string, action: string, data: any = {}) => processPlayerAction(s, id, action, data);

describe('confession gate', () => {
  it('opens after a confessor dies by confessing their last card and everyone else keeps silent', () => {
    const a = player('A', [N, N]);
    a.cards[0].isRevealed = true;
    let s = confession([player('H', [N, N], { isHost: true }), a, player('B', [W, N]), player('D', [N, N])]);
    s = act(s, 'A', 'SELF_REVEAL', { cardId: a.cards[1].id });
    expect(s.players.find(p => p.id === 'A')!.isDead).toBe(true);
    expect(nightWaitingFor(s)).toBe(3);
    for (const id of ['H', 'B', 'D']) s = act(s, id, 'CONFESSION_PASS');
    // The dead confessor's id stays in the list, so a length comparison would never open.
    expect(s.nightConfirmations.length).toBe(4);
    expect(nightWaitingFor(s)).toBe(0);
    // ...and the host's own (redacted) view agrees, which is what the Night screen reads.
    expect(nightWaitingFor(redactStateFor(s, 'H'))).toBe(0);
    expect(advancePhase(s, GamePhase.NIGHT_CONFESSION).phase).toBe(GamePhase.NIGHT_RESOLUTION);
  });

  it('opens when a player who already chose goes offline', () => {
    let s = confession([player('H', [N, N], { isHost: true }), player('A', [N, N]), player('B', [W, N])]);
    s = act(s, 'A', 'CONFESSION_PASS');
    s = { ...s, players: s.players.map(p => (p.id === 'A' ? { ...p, isDisconnected: true } : p)) };
    expect(nightWaitingFor(s)).toBe(2);
    s = act(s, 'H', 'CONFESSION_PASS');
    s = act(s, 'B', 'CONFESSION_PASS');
    expect(nightWaitingFor(s)).toBe(0);
  });

  it('does not open early when an offline player chose and a living one has not', () => {
    let s = confession([player('H', [N, N], { isHost: true }), player('A', [N, N]), player('B', [W, N])]);
    s = act(s, 'A', 'CONFESSION_PASS');
    s = act(s, 'H', 'CONFESSION_PASS');
    s = { ...s, players: s.players.map(p => (p.id === 'A' ? { ...p, isDisconnected: true } : p)) };
    // Two ids in the list, two connected living players, but B has not chosen.
    expect(s.nightConfirmations.length).toBe(2);
    expect(nightWaitingFor(s)).toBe(1);
  });

  it('ignores ghosts (they never choose)', () => {
    let s = confession([player('H', [N, N], { isHost: true }), player('G', [N, N], { isGhost: true }), player('B', [W, N])]);
    s = act(s, 'H', 'CONFESSION_PASS');
    s = act(s, 'B', 'CONFESSION_PASS');
    expect(nightWaitingFor(s)).toBe(0);
  });
});

/* ---------------- render: same screen on every phone ---------------- */

const C = CardType.CONSTABLE;
const render = (state: GameState, viewerId: string, extra: Record<string, unknown> = {}) => {
  const view = redactStateFor(state, viewerId);
  const me = view.players.find(p => p.id === viewerId)!;
  return renderToStaticMarkup(React.createElement(Night, {
    gameState: view, myPlayerId: viewerId, myPlayer: me, myHand: me.cards, isHost: me.isHost, isDarkMode: true,
    sendAction: () => {}, advancePhase: () => {}, resolveNight: () => {},
    selectedPlayerId: null, setSelectedPlayerId: () => {}, selectedCardId: null, setSelectedCardId: () => {},
    currentDisplayFact: 'A fact.', ...extra,
  }));
};
const rows = (html: string) => (html.match(/<li[ >]/g) || []).length;
const youTags = (html: string) => (html.match(/oc-roll__you/g) || []).length;
/** Markup with the viewer's own "you" tag removed: what a glance at the screen shows. */
const glance = (html: string) => html.replace(/<span class="oc-roll__you"[^>]*>[^<]*<\/span>/g, '');

describe('night screens look the same for every role', () => {
  const night = (players: Player[], phase: GamePhase, extra: Partial<GameState> = {}): GameState => ({
    ...INITIAL_GAME_STATE, roomId: 'ROOM', phase, players, nightConfirmations: [], turnCounter: 1, ...extra,
  });

  it('small-game Constable step: the Constable lists the same rows as everyone else', () => {
    const s = night([player('H', [N, N], { isHost: true }), player('K', [C, N]), player('B', [W, N])], GamePhase.NIGHT_CONSTABLE, { isSmallGameMode: true });
    const htmls = ['H', 'K', 'B'].map(id => render(s, id));
    expect(htmls.map(rows)).toEqual([3, 3, 3]);
    expect(htmls.map(youTags)).toEqual([1, 1, 1]);
    expect(htmls.every(h => h.includes('Guard no one'))).toBe(true);
  });

  it('full-game Constable step: every phone leaves out its own seat', () => {
    const s = night([player('H', [N, N], { isHost: true }), player('K', [C, N]), player('B', [W, N]), player('D', [N, N])], GamePhase.NIGHT_CONSTABLE);
    const htmls = ['H', 'K', 'B', 'D'].map(id => render(s, id));
    expect(htmls.map(rows)).toEqual([3, 3, 3, 3]);
    expect(htmls.map(youTags)).toEqual([0, 0, 0, 0]);
    expect(htmls.some(h => h.includes('Guard no one'))).toBe(false);
  });

  it('first night: the agreed Black Cat is never drawn, not even on the coven\'s phones', () => {
    let s = night([player('H', [N, N], { isHost: true }), player('A', [W, N]), player('B', [W, N]), player('D', [N, N])], GamePhase.NIGHT_INITIAL_WITCH, { turnCounter: 0 });
    s = act(s, 'A', 'BLACK_CAT', { targetId: 'D' });
    s = act(s, 'B', 'BLACK_CAT', { targetId: 'D' });
    s = act(s, 'D', 'NIGHT_CONFIRM', { fakeTargetId: 'A' });
    expect(s.players.find(p => p.id === 'D')!.hasBlackCat).toBe(true);
    const htmls = ['H', 'A', 'B', 'D'].map(id => render(s, id));
    for (const h of htmls) expect(h).not.toMatch(/holds the Black Cat/);
    // Same markup at a glance on a witch's phone and a townsperson's.
    expect(glance(htmls[1])).toBe(glance(htmls[3]));
  });

  it('witch vote: the coven and the town see the same screen and the same band button', () => {
    const s = night([player('H', [N, N], { isHost: true }), player('A', [W, N]), player('D', [N, N])], GamePhase.NIGHT_WITCH_VOTE);
    const a = render(s, 'A'), d = render(s, 'D');
    expect(glance(a)).toBe(glance(d));
    expect(a).toContain('Pick a name to seal');
  });

  it('confession: a Witch holder\'s screen matches a townsperson\'s (every card picks the same way)', () => {
    const s = night([player('H', [N, N], { isHost: true }), player('A', [W, N]), player('D', [N, N])], GamePhase.NIGHT_CONFESSION);
    expect(render(s, 'A')).toBe(render(s, 'D'));
    expect(render(s, 'A')).not.toMatch(/cannot be confessed/);
  });

  it('confession: the host can end the period after a confession death', () => {
    const a = player('A', [N, N]);
    a.cards[0].isRevealed = true;
    let s = night([player('H', [N, N], { isHost: true }), a, player('B', [W, N])], GamePhase.NIGHT_CONFESSION);
    s = act(s, 'A', 'SELF_REVEAL', { cardId: a.cards[1].id });
    s = act(s, 'H', 'CONFESSION_PASS');
    expect(render(s, 'H')).toMatch(/disabled="">Waiting for everyone to choose/);
    s = act(s, 'B', 'CONFESSION_PASS');
    const html = render(s, 'H');
    expect(html).toContain('End confession period');
    expect(html).not.toMatch(/disabled="">End confession period/);
  });

  it('resolution: a target who died confessing is not offered lives/dies', () => {
    const t = player('T', [N, N]);
    t.cards[0].isRevealed = true;
    let s = night([player('H', [N, N], { isHost: true }), t, player('B', [W, N])], GamePhase.NIGHT_CONFESSION, { nightKillTargetId: 'T' });
    s = act(s, 'T', 'SELF_REVEAL', { cardId: t.cards[1].id });
    s = { ...s, phase: GamePhase.NIGHT_RESOLUTION };
    const html = render(s, 'H');
    expect(html).toContain('Continue to day');
    expect(html).not.toMatch(/T dies|Did not confess/);
  });
});
