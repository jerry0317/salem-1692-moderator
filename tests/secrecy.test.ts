/**
 * Secrecy suite: town-view indistinguishability.
 *
 * For every phase, build host states that differ ONLY in hidden information (who holds the Witch
 * and Constable cards, which names the secret actors tapped, whether the coven agreed, which
 * card a conspirator took, whether a ghost or a person is the Witch), all reached by the same
 * public schedule (the same seats tap, in the same order: that is what the table can see). Then
 * check, for every viewer who is outside the secret in every variant (the host seat included):
 *  1. the view they render is identical (the host seat's comes from screenView, exactly as App
 *     builds it, so the host's head and hand are covered too);
 *  2. the stream of messages the host sends them (logic/broadcast planUpdates) is identical,
 *     step by step: no message arrives only because a secret actor tapped.
 * And for traffic (what anyone near the table's Wi-Fi can see): in secret steps every phone,
 * secret actors included, gets the same number of messages of the same padded size.
 * Card ids are random labels re-keyed on shuffles, so views are compared with positional ids.
 */
import { describe, it, expect } from 'vitest';
import { CardType, GamePhase, GameState, Player } from '../types';
import { INITIAL_GAME_STATE, NIGHT_KILL_MESSAGES, WITCH_FOUND_MESSAGES, ALL_CARDS_REVEALED_MESSAGES } from '../constants';
import { processPlayerAction } from '../logic/actionHandlers';
import { advancePhase, resolveNight } from '../logic/phaseTransitions';
import { redactStateFor, screenView } from '../logic/view';
import { planUpdates, Outbox, recipients } from '../logic/broadcast';
import { byteLength, sealAction, unseal } from '../logic/wire';
import { holdsActiveConstable } from '../logic/rules';

const N = CardType.NOT_A_WITCH, W = CardType.WITCH, C = CardType.CONSTABLE;

const mkPlayer = (id: string, types: CardType[], extra: Partial<Player> = {}): Player => ({
  id, name: id, peerId: `peer-${id}`, isHost: false, isDead: false, hasBlackCat: false,
  cards: types.map((t, i) => ({ id: `${id}${i}`, type: t, isRevealed: false })),
  hasRevealedWitch: types.includes(W), immune: false, isDisconnected: false, ...extra,
});
const mkGame = (players: Player[], extra: Partial<GameState> = {}): GameState => ({
  ...INITIAL_GAME_STATE, roomId: 'ROOM', phase: GamePhase.DAY, players, turnCounter: 1,
  logs: [], playerTokens: Object.fromEntries(players.map(p => [p.id, `tok-${p.id}`])), ...extra,
});

/* ------------------------------------------------------------------ the table */
// Six seats. A is the host. F is a client who is never a secret party. Witch and Constable cards
// sit at hand positions 0/1 so position 2+ is always Not a Witch.
const SEATS = ['A', 'B', 'Cc', 'D', 'E', 'F'];
type Roles = { witches: string[]; constable: string; label: string };
const ROLES: Roles[] = [
  { witches: ['B'], constable: 'Cc', label: 'witch B (both Witch cards), constable Cc' },
  { witches: ['B', 'D'], constable: 'E', label: 'witches B+D, constable E' },
  { witches: ['Cc', 'E'], constable: 'B', label: 'witches Cc+E, constable B' },
  { witches: ['D'], constable: 'Cc', label: 'witch D (both), constable Cc' },
  { witches: ['E', 'B'], constable: 'D', label: 'witches E+B, constable D' },
];
const VIEWERS = ['A', 'F'];

const table = (r: Roles, phase: GamePhase): GameState => mkGame(SEATS.map(id => {
  const w = r.witches.includes(id) ? (r.witches.length === 1 ? [W, W] : [W, N]) : [N, N];
  const hand = [w[0], id === r.constable ? C : w[1], N, N, N];
  return mkPlayer(id, hand, { isHost: id === 'A' });
}), { phase });

const act = (s: GameState, who: string, action: string, data: any = {}) => processPlayerAction(s, who, action, data);

/** What the phone in `seat` sends when its player taps `name` in this step (the UI is the same for everyone). */
const tap = (s: GameState, seat: string, name: string): GameState => {
  const me = s.players.find(p => p.id === seat)!;
  switch (s.phase) {
    case GamePhase.NIGHT_INITIAL_WITCH:
      return me.hasRevealedWitch ? act(s, seat, 'BLACK_CAT', { targetId: name }) : act(s, seat, 'NIGHT_CONFIRM', { fakeTargetId: name });
    case GamePhase.NIGHT_WITCH_VOTE:
      return me.hasRevealedWitch ? act(s, seat, 'KILL_VOTE', { targetId: name }) : act(s, seat, 'NIGHT_CONFIRM', { fakeTargetId: name });
    case GamePhase.NIGHT_CONSTABLE:
      return holdsActiveConstable(me) ? act(s, seat, 'GUARD_VOTE', { targetId: name }) : act(s, seat, 'NIGHT_CONFIRM', { fakeTargetId: name });
    default:
      throw new Error(`no sealed step in ${s.phase}`);
  }
};

/* ------------------------------------------------------------------ comparison */
// The wording of a death line is picked at random from a pool (cosmetic): compare the pool, not the wording.
const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const POOLS = [NIGHT_KILL_MESSAGES, WITCH_FOUND_MESSAGES, ALL_CARDS_REVEALED_MESSAGES].map((pool, i) =>
  ({ i, res: pool.map(t => new RegExp(`^${escape(t).split('\\{name\\}').join('(.+)')}$`)) }));
const poolLine = (m: string) => {
  for (const { i, res } of POOLS) for (const re of res) { const x = re.exec(m); if (x) return `<pool ${i}: ${x[1]}>`; }
  return m;
};

/** Positional card ids, own cards sorted (shuffles reorder them), log text only. */
const normalise = (v: GameState): any => {
  const j: any = JSON.parse(JSON.stringify(v));
  j.logs = j.logs.map((l: any) => poolLine(l.message));
  j.players.forEach((p: any, pi: number) => {
    p.cards.sort((a: any, b: any) => (Number(a.isRevealed) - Number(b.isRevealed)) || String(a.type ?? '').localeCompare(String(b.type ?? '')));
    p.cards.forEach((c: any, ci: number) => { c.id = `p${pi}c${ci}`; });
  });
  j.conspiracySelections = (j.conspiracySelections || []).map((x: any) => ({ ...x, selectedCardId: x.selectedCardId ? '<id>' : '' }));
  return j;
};

const isOutside = (s: GameState, id: string) => {
  const p = s.players.find(x => x.id === id)!;
  return !p.hasRevealedWitch && !holdsActiveConstable(p);
};

/** The screen a seat renders: the host seat through screenView (as App does), clients the redacted view. */
const screenOf = (s: GameState, seat: string) => {
  const host = s.players.find(p => p.id === seat)?.isHost ?? false;
  const { viewState, myPlayer } = host ? screenView(s, seat, true) : screenView(redactStateFor(s, seat), seat, false);
  return { view: normalise(viewState), me: JSON.parse(JSON.stringify(myPlayer)) };
};

type Variant = { label: string; s: GameState };
function expectSameScreens(name: string, variants: Variant[], viewers = VIEWERS) {
  let checked = 0;
  for (const v of viewers) {
    if (variants.some(x => !isOutside(x.s, v))) continue;
    checked++;
    const base = screenOf(variants[0].s, v);
    for (const x of variants.slice(1)) {
      expect(screenOf(x.s, v).view, `${name}: viewer ${v} sees a difference between "${variants[0].label}" and "${x.label}"`).toEqual(base.view);
    }
  }
  expect(checked, `${name}: no viewer outside the secret`).toBeGreaterThan(0);
}

/** Message stream to a viewer while a schedule runs: per step, the normalised messages it received. */
function streamFor(states: GameState[], viewer: string): string[] {
  const outbox: Outbox = new Map();
  return states.map(s => planUpdates(s, outbox, 'A')
    .filter(m => m.seatId === viewer)
    .map(m => JSON.stringify(m.type === 'UPDATE_STATE' ? { t: m.type, v: normalise(m.gameState) } : { t: m.type, n: m.cards.length }))
    .join('|'));
}

/** Run a schedule of taps, keeping every intermediate state. */
const run = (s0: GameState, taps: [string, string][]): GameState[] => {
  const out = [s0];
  let s = s0;
  for (const [seat, name] of taps) { s = tap(s, seat, name); out.push(s); }
  return out;
};

/**
 * Public schedule for a sealed step: everyone taps once, B, D and Cc tap again on a different name
 * ("Seal Y instead": the button only offers a re-seal on a new name, for every role).
 */
const schedule = (names: Record<string, string>, again: Record<string, string>): [string, string][] => [
  ['B', names.B], ['F', names.F], ['Cc', names.Cc], ['A', names.A], ['D', names.D], ['E', names.E],
  ['B', again.B], ['D', again.D], ['Cc', again.Cc],
];
// Two different sets of choices (each seat's tapped names are private); targets avoid self for the
// Constable step (4+ players may not guard themselves).
const CHOICES: { names: Record<string, string>; again: Record<string, string> }[] = [
  { names: { A: 'D', B: 'D', Cc: 'D', D: 'F', E: 'D', F: 'B' }, again: { B: 'E', D: 'B', Cc: 'A' } },
  { names: { A: 'B', B: 'E', Cc: 'F', D: 'A', E: 'Cc', F: 'D' }, again: { B: 'F', D: 'E', Cc: 'A' } },
  { names: { A: 'Cc', B: 'A', Cc: 'E', D: 'Cc', E: 'A', F: 'E' }, again: { B: 'D', D: 'A', Cc: 'F' } },
];

const SEALED = [GamePhase.NIGHT_INITIAL_WITCH, GamePhase.NIGHT_WITCH_VOTE, GamePhase.NIGHT_CONSTABLE];

describe('secrecy: sealed night steps (roles and choices hidden)', () => {
  for (const phase of SEALED) {
    it(`${phase}: every screen and every message stream is the same whatever the roles and choices`, () => {
      const runs: { label: string; states: GameState[] }[] = [];
      for (const r of ROLES) for (const [ci, c] of CHOICES.entries()) {
        runs.push({ label: `${r.label}, choices ${ci}`, states: run(table(r, phase), schedule(c.names, c.again)) });
      }
      const steps = runs[0].states.length;
      for (let i = 0; i < steps; i++) {
        expectSameScreens(`${phase} step ${i}`, runs.map(x => ({ label: x.label, s: x.states[i] })));
      }
      for (const v of VIEWERS) {
        if (v === 'A') continue; // the host seat is not sent messages; its screen is checked above
        const base = streamFor(runs[0].states, v);
        for (const x of runs.slice(1)) expect(streamFor(x.states, v), `${phase}: messages to ${v} differ for "${x.label}"`).toEqual(base);
        // All or none: every accepted tap, whoever made it, reaches every phone once.
        expect(base.slice(1).every(m => m.split('|').filter(x => x.includes('UPDATE_STATE')).length === 1), `${phase}: ${v} missed a tap's update`).toBe(true);
      }
    });
  }

  it('NIGHT_INITIAL_WITCH: no phone, Witch or not, shows the Black Cat before Day (P1, P2)', () => {
    for (const r of ROLES) {
      let s = table(r, GamePhase.NIGHT_INITIAL_WITCH);
      // The coven agrees on the host's seat.
      for (const w of r.witches) s = act(s, w, 'BLACK_CAT', { targetId: 'A' });
      expect(s.players.find(p => p.id === 'A')!.hasBlackCat).toBe(true); // host state knows
      for (const seat of SEATS) {
        const { viewState, myPlayer } = seat === 'A' ? screenView(s, 'A', true) : screenView(redactStateFor(s, seat), seat, false);
        expect(viewState.players.some(p => p.hasBlackCat), `${r.label}: ${seat}'s list shows a cat`).toBe(false);
        expect(myPlayer!.hasBlackCat, `${r.label}: ${seat}'s head/hand shows a cat`).toBe(false);
      }
      // A witch targeting themself: still no cat on their own phone.
      const w = r.witches[0];
      let t = table(r, GamePhase.NIGHT_INITIAL_WITCH);
      for (const x of r.witches) t = act(t, x, 'BLACK_CAT', { targetId: w });
      expect(screenView(redactStateFor(t, w), w, false).myPlayer!.hasBlackCat).toBe(false);
      // From Day the cat is public, on every phone alike.
      const day = advancePhase(s, GamePhase.NIGHT_INITIAL_WITCH);
      for (const seat of SEATS) {
        const v = seat === 'A' ? screenView(day, 'A', true).viewState : redactStateFor(day, seat);
        expect(v.players.find(p => p.id === 'A')!.hasBlackCat).toBe(true);
      }
    }
  });

  it('NIGHT_INITIAL_WITCH: the Witches see their agreement (witchVotes), never the cat', () => {
    const r = ROLES[1];
    let s = table(r, GamePhase.NIGHT_INITIAL_WITCH);
    s = act(s, 'B', 'BLACK_CAT', { targetId: 'F' });
    s = act(s, 'D', 'BLACK_CAT', { targetId: 'F' });
    const v = redactStateFor(s, 'B');
    expect(v.witchVotes.map(x => x.targetId)).toEqual(['F', 'F']);
    expect(v.players.some(p => p.hasBlackCat)).toBe(false);
  });

  it('Dawn ends the same way whether the coven agreed or not (R2.7 tie-break, P55)', () => {
    const r = ROLES[1]; // witches B + D
    const agree = run(table(r, GamePhase.NIGHT_INITIAL_WITCH), [['B', 'E'], ['D', 'E'], ['A', 'B'], ['Cc', 'B'], ['E', 'B'], ['F', 'B']]);
    const split = run(table(r, GamePhase.NIGHT_INITIAL_WITCH), [['B', 'E'], ['D', 'F'], ['A', 'B'], ['Cc', 'B'], ['E', 'B'], ['F', 'B']]);
    const dayA = advancePhase(agree[agree.length - 1], GamePhase.NIGHT_INITIAL_WITCH);
    for (let i = 0; i < 30; i++) {
      const dayS = advancePhase(split[split.length - 1], GamePhase.NIGHT_INITIAL_WITCH);
      const holder = dayS.players.filter(p => p.hasBlackCat).map(p => p.id);
      expect(holder.length).toBe(1);
      expect(['E', 'F']).toContain(holder[0]);
      // Apart from where the cat sits, the Day looks the same: no log line, nothing else.
      const strip = (s: GameState, v: string) => { const n = normalise(redactStateFor(s, v)); n.players.forEach((p: any) => { p.hasBlackCat = false; }); return n; };
      expect(strip(dayS, 'F')).toEqual(strip(dayA, 'F'));
    }
  });
});

describe('secrecy: the rest of the night and the day', () => {
  /** A whole night from Day: kill vote (target A, agreed), guard (on `guard`), confession passes. */
  const night = (r: Roles, guard: string, choice: number) => {
    const c = CHOICES[choice];
    let s = advancePhase(table(r, GamePhase.DAY), GamePhase.DAY);
    const states: GameState[] = [s];
    // The coven's last word is A (town in every variant, so the death reveals nothing hidden). A
    // Witch who taps twice first picks someone else, so every re-tap is a change, as the UI allows.
    const taps = schedule(c.names, c.again);
    for (const [k, [seat, name]] of taps.entries()) {
      const tapsAgain = taps.slice(k + 1).some(([x]) => x === seat);
      s = tap(s, seat, r.witches.includes(seat) ? (tapsAgain ? (name === 'A' ? 'F' : name) : 'A') : name); states.push(s);
    }
    s = advancePhase(s, GamePhase.NIGHT_WITCH_VOTE); states.push(s);
    for (const seat of ['F', 'A', 'B', 'Cc', 'D', 'E']) {
      const name = holdsActiveConstable(s.players.find(p => p.id === seat)) ? guard : c.names[seat];
      s = tap(s, seat, name); states.push(s);
    }
    s = advancePhase(s, GamePhase.NIGHT_CONSTABLE); states.push(s);
    for (const seat of SEATS) { s = act(s, seat, 'CONFESSION_PASS'); states.push(s); }
    s = advancePhase(s, GamePhase.NIGHT_CONFESSION); states.push(s);
    s = resolveNight(s, true); states.push(s);
    return states;
  };

  it('kill vote, Constable, Confession, Resolution and the next Day: same screens and messages', () => {
    // Same public outcome (target A dies, Gavel on F) under different roles and private taps.
    const runs = ROLES.flatMap((r, i) => [0, 1].map(ch => ({ label: `${r.label} / ${ch}`, states: night(r, 'F', (i + ch) % CHOICES.length) })));
    const steps = runs[0].states.length;
    for (const x of runs) expect(x.states.length).toBe(steps);
    for (let i = 0; i < steps; i++) expectSameScreens(`night step ${i} (${runs[0].states[i].phase})`, runs.map(x => ({ label: x.label, s: x.states[i] })));
    const base = streamFor(runs[0].states, 'F');
    for (const x of runs.slice(1)) expect(streamFor(x.states, 'F'), `messages to F differ for "${x.label}"`).toEqual(base);
  });

  it('Confession: the hidden target never shows (only the Gavel, which is public then)', () => {
    const mk = (target: string) => {
      let s = advancePhase(table(ROLES[0], GamePhase.DAY), GamePhase.DAY);
      s = act(s, 'B', 'KILL_VOTE', { targetId: target });
      s = advancePhase(s, GamePhase.NIGHT_WITCH_VOTE);
      s = act(s, 'Cc', 'GUARD_VOTE', { targetId: 'A' });
      return advancePhase(s, GamePhase.NIGHT_CONSTABLE);
    };
    expectSameScreens('confession target D vs E vs F', [{ label: 'D', s: mk('D') }, { label: 'E', s: mk('E') }, { label: 'F', s: mk('F') }]);
  });

  it('Conspiracy: during the picks, and after (conversion stays hidden, ids are re-keyed)', () => {
    // Witch card in A's... no: witch B (both cards) sits right of A. C takes from B: the Witch or not.
    const r = ROLES[0];
    const base = act(table(r, GamePhase.DAY), 'A', 'TRIGGER_CONSPIRACY');
    const pick = (s: GameState, who: string, from: string, pos: number) => act(s, who, 'CONSPIRACY_SELECT', { cardId: `${from}${pos}` });
    const takeW = pick(base, 'Cc', 'B', 0);
    const takeN = pick(base, 'Cc', 'B', 3);
    expectSameScreens('conspiracy during: Cc took a Witch vs a plain card', [{ label: 'W', s: takeW }, { label: 'N', s: takeN }]);
    const finish = (s: GameState) => {
      for (const [who, from, pos] of [['B', 'A', 2], ['D', 'Cc', 2], ['E', 'D', 2], ['F', 'E', 2], ['A', 'F', 2]] as const) s = pick(s, who, from, pos);
      return s;
    };
    const afterW = finish(takeW), afterN = finish(takeN);
    expect(afterW.phase).toBe(GamePhase.DAY);
    expect(afterW.players.find(p => p.id === 'Cc')!.hasRevealedWitch).toBe(true);
    expect(afterN.players.find(p => p.id === 'Cc')!.hasRevealedWitch).toBe(false);
    expectSameScreens('after conspiracy: Cc converted vs not', [{ label: 'converted', s: afterW }, { label: 'not', s: afterN }]);
    const before = new Set(redactStateFor(base, 'F').players.flatMap(p => p.cards.map(c => c.id)));
    const after = redactStateFor(afterN, 'F').players.flatMap(p => p.cards.filter(c => !c.isRevealed).map(c => c.id));
    expect(after.filter(id => before.has(id))).toEqual([]);
  });

  it('Conspiracy: re-picking does not reorder anything others can see', () => {
    const base = act(table(ROLES[0], GamePhase.DAY), 'A', 'TRIGGER_CONSPIRACY');
    const once = act(act(base, 'B', 'CONSPIRACY_SELECT', { cardId: 'A2' }), 'Cc', 'CONSPIRACY_SELECT', { cardId: 'B2' });
    const re = act(act(act(base, 'B', 'CONSPIRACY_SELECT', { cardId: 'A3' }), 'Cc', 'CONSPIRACY_SELECT', { cardId: 'B2' }), 'B', 'CONSPIRACY_SELECT', { cardId: 'A2' });
    // (stepTick counts the taps, which the table sees anyway: three taps vs two.)
    const noTick = (v: GameState) => ({ ...normalise(v), stepTick: 0 });
    expect(noTick(redactStateFor(re, 'F'))).toEqual(noTick(redactStateFor(once, 'F')));
    // Picking order does not show either: seat order only.
    const other = act(act(base, 'Cc', 'CONSPIRACY_SELECT', { cardId: 'B2' }), 'B', 'CONSPIRACY_SELECT', { cardId: 'A2' });
    expect(redactStateFor(other, 'F').conspiracySelections).toEqual(redactStateFor(once, 'F').conspiracySelections);
  });
});

describe('secrecy: 2-3 player games (ghosts)', () => {
  const small = (witch: 'G' | 'P2', constable: 'G' | 'P3' | 'P2', phase: GamePhase) => mkGame([
    mkPlayer('P1', [N, N, N, N, N], { isHost: true }),
    mkPlayer('P2', [witch === 'P2' ? W : N, constable === 'P2' ? C : N, N, N, N]),
    mkPlayer('P3', [constable === 'P3' ? C : N, N, N, N, N]),
    mkPlayer('G', [witch === 'G' ? W : N, constable === 'G' ? C : N, N, N, N], { isGhost: true, peerId: '' }),
  ], { phase, isSmallGameMode: true });

  it('first night start: a ghost Witch (random cat at once) looks exactly like a person Witch', () => {
    for (let i = 0; i < 40; i++) {
      const gw = advancePhase(small('G', 'P3', GamePhase.SETUP), GamePhase.SETUP);
      const pw = advancePhase(small('P2', 'P3', GamePhase.SETUP), GamePhase.SETUP);
      expect(gw.players.filter(p => p.hasBlackCat)).toHaveLength(1); // placed at random, in the host state only
      expectSameScreens('small dawn start', [{ label: 'ghost witch', s: gw }, { label: 'P2 witch', s: pw }], ['P1']);
      // The host seat never sees the random cat land on it before Day (P1).
      expect(screenView(gw, 'P1', true).myPlayer!.hasBlackCat).toBe(false);
    }
  });

  it('witch-vote start and Constable step: ghost vs person roles look the same', () => {
    const nG = advancePhase(small('G', 'P3', GamePhase.DAY), GamePhase.DAY);
    const nP = advancePhase(small('P2', 'P3', GamePhase.DAY), GamePhase.DAY);
    expectSameScreens('small witch-vote start', [{ label: 'ghost witch', s: nG }, { label: 'P2 witch', s: nP }], ['P1']);
    // P3 taps once either way: a seal (the ghost holds the lantern) or the Constable's "no one".
    const c1 = advancePhase(act(small('P2', 'G', GamePhase.NIGHT_CONSTABLE), 'P3', 'NIGHT_CONFIRM', {}), GamePhase.NIGHT_CONSTABLE);
    const c2 = advancePhase(act(small('P2', 'P3', GamePhase.NIGHT_CONSTABLE), 'P3', 'GUARD_SKIP'), GamePhase.NIGHT_CONSTABLE);
    expectSameScreens('small confession: ghost Constable vs P3 skipped', [{ label: 'ghost C', s: c1 }, { label: 'P3 skip', s: c2 }], ['P1']);
  });
});

describe('secrecy: the host seat renders exactly what a phone in that seat would get (P1)', () => {
  it('every phase: same view and same myPlayer as a client in the same seat (bar the host flag and its seal count)', () => {
    const phases = [GamePhase.SETUP, ...SEALED, GamePhase.DAY, GamePhase.NIGHT_CONFESSION, GamePhase.NIGHT_RESOLUTION, GamePhase.CONSPIRACY, GamePhase.GAME_OVER];
    for (const r of ROLES) for (const phase of phases) {
      const states = run(table(r, phase), SEALED.includes(phase) ? schedule(CHOICES[0].names, CHOICES[0].again) : []);
      for (const s of states) {
        const host = screenView(s, 'A', true);
        const asClientState = { ...s, players: s.players.map(p => p.id === 'A' ? { ...p, isHost: false } : p) };
        const client = screenView(redactStateFor(asClientState, 'A'), 'A', false);
        const strip = (v: GameState) => ({ ...v, nightConfirmations: [], players: v.players.map(p => ({ ...p, isHost: false })) });
        expect(strip(host.viewState)).toEqual(strip(client.viewState));
        expect({ ...host.myPlayer, isHost: false }).toEqual({ ...client.myPlayer, isHost: false });
      }
    }
  });
});

describe('secrecy: what no view ever carries', () => {
  const states = (): GameState[] => {
    const out: GameState[] = [];
    for (const phase of [GamePhase.SETUP, ...SEALED, GamePhase.DAY, GamePhase.NIGHT_CONFESSION, GamePhase.NIGHT_RESOLUTION, GamePhase.CONSPIRACY]) {
      out.push(...run(table(ROLES[1], phase), SEALED.includes(phase) ? schedule(CHOICES[1].names, CHOICES[1].again) : []));
    }
    return out;
  };
  it('no PeerJS ids, no tokens, and only your own seal', () => {
    for (const s of states()) for (const seat of SEATS) {
      const v = seat === 'A' ? screenView(s, 'A', true).viewState : redactStateFor(s, seat);
      expect(v.playerTokens).toBeUndefined();
      expect(v.players.every(p => p.peerId === '')).toBe(true);
      expect(JSON.stringify(v)).not.toMatch(/tok-|peer-/);
      if (seat !== 'A') expect(v.nightConfirmations.every(id => id === seat)).toBe(true);
    }
  });
  it('the host seat gets who has sealed in seat order, never sealing order', () => {
    let s = table(ROLES[0], GamePhase.NIGHT_WITCH_VOTE);
    s = tap(s, 'E', 'A'); s = tap(s, 'B', 'D'); s = tap(s, 'F', 'A');
    expect(screenView(s, 'A', true).viewState.nightConfirmations).toEqual(['B', 'E', 'F']);
  });
  it('the host seat drops dead and offline sealers, so its count is "who still has to choose"', () => {
    let s = table(ROLES[0], GamePhase.NIGHT_CONFESSION);
    s = act(s, 'F', 'CONFESSION_PASS');
    s = act(s, 'E', 'CONFESSION_PASS');
    s = { ...s, players: s.players.map(p => p.id === 'E' ? { ...p, isDisconnected: true } : p) };
    expect(screenView(s, 'A', true).viewState.nightConfirmations).toEqual(['F']);
  });
});

describe('secrecy: traffic (message count and size) never shows who is in a secret', () => {
  /** Per step, per recipient: "<type>:<padded bytes>" for every message planUpdates sends. */
  const traffic = (states: GameState[], host = 'A') => {
    const outbox: Outbox = new Map();
    return states.map(s => {
      const msgs = planUpdates(s, outbox, host);
      const per: Record<string, string[]> = {};
      for (const p of recipients(s, host)) per[p.id] = [];
      for (const m of msgs) per[m.seatId].push(`${m.type}:${byteLength(m.wire)}`);
      return per;
    });
  };
  const expectUniform = (name: string, states: GameState[], host = 'A') => {
    for (const [i, per] of traffic(states, host).entries()) {
      const seen = new Set(Object.values(per).map(x => x.join(',')));
      expect(seen.size, `${name} step ${i}: ${JSON.stringify(per)}`).toBe(1);
    }
  };

  it('two Witches and a Townsperson: a Witch vote reaches all three phones, one same-sized UPDATE_STATE each', () => {
    const host = mkPlayer('H', [N, N, N], { isHost: true, peerId: 'HOST' });
    let s = mkGame([host, mkPlayer('W1', [W, N, N]), mkPlayer('W2', [W, N, N]), mkPlayer('T', [N, N, N])], { phase: GamePhase.NIGHT_WITCH_VOTE });
    const outbox: Outbox = new Map();
    planUpdates(s, outbox, 'H');
    s = act(s, 'W1', 'KILL_VOTE', { targetId: 'T' });
    const msgs = planUpdates(s, outbox, 'H');
    expect(msgs.map(m => `${m.seatId}:${m.type}`)).toEqual(['W1:UPDATE_STATE', 'W2:UPDATE_STATE', 'T:UPDATE_STATE']);
    expect(new Set(msgs.map(m => byteLength(m.wire))).size).toBe(1);
    // The padded payload still opens to the seat's own view.
    const t = unseal({ type: 'UPDATE_STATE', payload: { wire: msgs[2].wire } });
    expect(t.payload.gameState.witchVotes).toEqual([]);
    const w2 = unseal({ type: 'UPDATE_STATE', payload: { wire: msgs[1].wire } });
    expect(w2.payload.gameState.witchVotes.map((v: any) => v.targetId)).toEqual(['T']);
  });

  it('every sealed step and the Conspiracy: same count and size for every phone, coven and Constable included', () => {
    for (const phase of SEALED) for (const r of ROLES) {
      expectUniform(`${phase} ${r.label}`, run(table(r, phase), schedule(CHOICES[1].names, CHOICES[1].again)));
    }
    const base = act(table(ROLES[1], GamePhase.DAY), 'A', 'TRIGGER_CONSPIRACY');
    const states = [base];
    let s = base;
    for (const [who, from, pos] of [['Cc', 'B', 0], ['B', 'A', 2], ['Cc', 'B', 3], ['D', 'Cc', 2], ['E', 'D', 2]] as const) {
      s = act(s, who, 'CONSPIRACY_SELECT', { cardId: `${from}${pos}` }); states.push(s);
    }
    expect(s.phase).toBe(GamePhase.CONSPIRACY);
    expectUniform('conspiracy picks', states);
  });

  it('dead phones get the same traffic too, and a dead Witch no longer sees the coven or the target', () => {
    const r = ROLES[1]; // witches B + D
    let s = table(r, GamePhase.NIGHT_WITCH_VOTE);
    s = { ...s, players: s.players.map(p => p.id === 'D' ? { ...p, isDead: true, cards: p.cards.map(c => ({ ...c, isRevealed: true })) } : p) };
    const states = [s];
    for (const [seat, name] of [['B', 'F'], ['E', 'A'], ['F', 'B'], ['B', 'E']] as [string, string][]) { s = tap(s, seat, name); states.push(s); }
    expectUniform('night with a dead Witch', states);
    const dead = redactStateFor(s, 'D');
    expect(dead.witchVotes).toEqual([]);
    expect(dead.nightKillTargetId).toBeNull();
    expect(dead.players.find(p => p.id === 'B')!.hasRevealedWitch).toBe(true); // still knows the team
    expect(redactStateFor(s, 'B').witchVotes.map(v => v.targetId)).toEqual(['E']);
  });

  it('re-seals: a new name is accepted the same way for every role; the same name changes nothing for any role', () => {
    const r = ROLES[0]; // witch B, constable Cc
    let s = table(r, GamePhase.NIGHT_WITCH_VOTE);
    s = tap(tap(s, 'B', 'D'), 'F', 'D');
    expect(tap(s, 'B', 'D')).toBe(s);
    expect(tap(s, 'F', 'D')).toBe(s);
    const w = tap(s, 'B', 'E'), t = tap(s, 'F', 'E');
    expect(w.stepTick).toBe((s.stepTick || 0) + 1);
    expect(t.stepTick).toBe((s.stepTick || 0) + 1);
    // The Townsperson's decoy moves with the re-seal (Game Over fun stats).
    expect(t.fakeVotes).toEqual({ E: 1 });
    expect(redactStateFor(t, 'F').fakeSeals).toBeUndefined();
    let c = table(r, GamePhase.NIGHT_CONSTABLE);
    c = tap(tap(c, 'Cc', 'D'), 'F', 'D');
    expect(tap(c, 'Cc', 'D')).toBe(c);
    expect(tap(c, 'F', 'D')).toBe(c);
    expect(tap(c, 'Cc', 'E').stepTick).toBe(tap(c, 'F', 'E').stepTick);
  });

  it('every role\'s tap leaves the phone at the same padded size', () => {
    const sizes = new Set([
      sealAction('KILL_VOTE', { targetId: 'abcdef12' }), sealAction('NIGHT_CONFIRM', { fakeTargetId: 'abcdef12' }),
      sealAction('BLACK_CAT', { targetId: 'abcdef12' }), sealAction('GUARD_VOTE', { targetId: 'abcdef12' }),
      sealAction('GUARD_SKIP', {}), sealAction('NIGHT_CONFIRM', {}), sealAction('CONFESSION_PASS', {}),
    ].map(m => byteLength((m.payload as { wire: string }).wire)));
    expect(sizes.size).toBe(1);
    const back = unseal(sealAction('KILL_VOTE', { targetId: 'X' }));
    expect(back).toEqual({ type: 'ACTION', payload: { action: 'KILL_VOTE', data: { targetId: 'X' } } });
  });
});
