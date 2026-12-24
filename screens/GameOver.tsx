import React from 'react';
import { GameState, Player, CardType, DeathCause } from '../types';
import { Button, Ledger, NameRoll, RolePip, StageActions, WaxSeal } from '../ui';
import type { NameRollRow } from '../ui';
import { clearSession, loadSession } from '../services/sessionStorage';
import { ordinalWord, recordEntries, recordText } from './common';

export interface GameOverProps {
  gameState: GameState;
  /** True for the first few seconds after the game ends: plays the one celebratory motion (seal stamp). */
  showConfetti: boolean;
  /**
   * This phone is the host. The host's "Play again" lives in the band's host zone (HostControls),
   * so the screen only adds its own for everyone else. Falls back to the saved session when omitted.
   */
  isHost?: boolean;
}

/*
 * Local styles for this screen only (prefix go-). Motion is transform/opacity only.
 * Layout contract: nothing here is sticky or fixed and nothing scrolls on its own; the stage paints
 * the dawn (CandleStage `dawn`) and "Play again" goes through the band.
 */
const STYLES = `
.go-wrap { padding-bottom: 4px; }
.go-verdict { display: flex; align-items: flex-end; gap: 12px; margin-top: 10px; }
.go-mark { flex: none; width: 40px; height: 112px; color: var(--oc-ash); }
.go-mark--dawn { height: 64px; margin-bottom: 2px; }
.go-mark svg { display: block; width: 100%; height: 100%; overflow: visible; }
.go-smoke path { fill: none; stroke: #B8AA92; stroke-linecap: round; opacity: 0; animation: go-rise 6s ease-in infinite; }
.go-smoke path:nth-child(2) { animation-duration: 8s; animation-delay: 2s; }
.go-smoke path:nth-child(3) { animation-duration: 7s; animation-delay: 4s; }
@keyframes go-rise {
  0% { transform: translateY(14px); opacity: 0; }
  20% { opacity: .55; }
  100% { transform: translateY(-26px); opacity: 0; }
}
.go-h1 { font-family: var(--oc-fell); font-weight: 400; font-size: 40px; line-height: 1.04; color: var(--oc-tallow); margin: 0 0 -4px;
  flex: 1; min-width: 0; text-wrap: balance; overflow-wrap: break-word; }
.go-lede { margin: 14px 0 0; font-size: var(--oc-fs-body); line-height: 1.45; color: #B5A386; max-width: 36ch; text-wrap: pretty; }
.go-sec { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-top: 24px; margin-bottom: 2px; }
.go-sec small { font-family: var(--oc-sans); font-size: 14px; color: var(--oc-ash); font-variant-numeric: lining-nums; text-align: right; }
.go-empty { margin: 0; font-size: 15px; color: var(--oc-ash); padding: 10px 2px; border-bottom: 1px solid var(--oc-rule); }
.go-ledger { margin-top: 24px; }
.go-award { margin-top: 24px; display: flex; gap: 12px; align-items: flex-start; }
.go-award > :first-child { flex: none; }
.go-award p { margin: 0; min-width: 0; font-size: 15px; line-height: 1.45; color: var(--oc-ash); overflow-wrap: break-word; text-wrap: pretty; }
.go-award em { display: block; font-family: var(--oc-fell); font-style: italic; font-size: 18px; color: var(--oc-tallow); margin-bottom: 2px; }
.go-award b { font-weight: 500; color: var(--oc-tallow); }
.go-record { margin-top: 24px; border-top: 1px solid var(--oc-rule); }
.go-record summary { cursor: pointer; min-height: 48px; display: flex; align-items: center; gap: 10px; font-family: var(--oc-fell); font-style: italic; font-size: 18px; color: var(--oc-ash); list-style: none; -webkit-tap-highlight-color: transparent; }
.go-record summary::-webkit-details-marker { display: none; }
.go-record summary small { font-family: var(--oc-sans); font-style: normal; font-size: 14px; color: var(--oc-ash-dim); font-variant-numeric: lining-nums; }
.go-record summary::after { content: "+"; margin-left: auto; font-family: var(--oc-sans); font-style: normal; font-size: 22px; color: var(--oc-ash); }
.go-record[open] summary::after { content: "\\2013"; }
.go-record summary:focus-visible { outline: 2px solid var(--oc-flame); outline-offset: 2px; }
.go-record .oc-rec-list ol li { font-size: 16px; padding: 7px 0; }
@media (prefers-reduced-motion: reduce) { .go-smoke path { animation: none !important; opacity: .35; } }
@media (max-width: 370px) { .go-h1 { font-size: 34px; } }
`;

/** Snuffed stub with smoke rising in its own column, beside (never through) the headline. */
const SnuffedMark: React.FC = () => (
  <span className="go-mark" aria-hidden="true">
    <svg viewBox="0 10 40 122">
      <g className="go-smoke" strokeWidth="2">
        <path d="M20 96 C14 84 26 76 20 64 C14 52 26 44 20 30" />
        <path d="M21 96 C28 86 16 76 23 62 C30 50 18 40 24 24" strokeWidth="1.4" />
        <path d="M19 96 C12 88 22 80 16 70" strokeWidth="1.2" />
      </g>
      <path d="M20 108 V100" stroke="#3A2A1C" strokeWidth="1.6" strokeLinecap="round" transform="rotate(14 20 108)" />
      <circle cx="21.5" cy="100.5" r="1.4" fill="#C8561C" opacity=".8" />
      <rect x="13" y="108" width="14" height="16" rx="1.5" fill="#D9C9A4" />
      <path d="M4 126 H36 Q38 126 38 128 Q38 131 35 131 H5 Q2 131 2 128 Q2 126 4 126Z" fill="#3B2C1E" />
    </svg>
  </span>
);

/** Low sun on a horizon: the light comes from outside the room for once. */
const DawnMark: React.FC = () => (
  <span className="go-mark go-mark--dawn" aria-hidden="true" style={{ color: '#C9CFC8' }}>
    <svg viewBox="0 68 40 64">
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".75">
        <path d="M20 84 V74 M8 92 L3 87 M32 92 L37 87 M11 86 L7 79 M29 86 L33 79" />
      </g>
      <path d="M6 116 A14 14 0 0 1 34 116 Z" fill="currentColor" opacity=".85" />
      <path d="M0 117 H40" stroke="currentColor" strokeWidth="1.6" opacity=".6" />
      <path d="M6 124 H34 M12 130 H28" stroke="currentColor" strokeWidth="1.2" opacity=".35" />
    </svg>
  </span>
);

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** "three" (words up to twelve, then digits), so two counts never collide as "2. 3". */
const numberWord = (n: number) => NUMBER_WORDS[n] ?? String(n);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${numberWord(n)} times`);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const andList = (names: string[]) =>
  names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

const playAgain = () => { clearSession(); window.location.reload(); };

/** Game over: verdict, coven vs town, ledger, most suspicious, full record; "Play again" in the band. */
export const GameOver: React.FC<GameOverProps> = ({ gameState, showConfetti, isHost }) => {
  // The host's "Play again" is HostControls' (band, host zone); one label, one place, never two.
  const [savedHost] = React.useState(() => isHost === undefined && loadSession()?.isHost === true);
  const host = isHost ?? savedHost;
  const townWins = gameState.winner === 'TOWN_WIN';
  const losers = gameState.losers || [];
  // The last Townsperson converted by Conspiracy loses (current rules) - not listed with the Coven.
  const witchTeam = gameState.players.filter(p => p.hasRevealedWitch && !losers.includes(p.id));
  const townTeam = gameState.players.filter(p => !p.hasRevealedWitch || losers.includes(p.id));
  // Ghost seats (2-3 player games) hold cards but no one sat in them: never counted as people.
  const people = gameState.players.filter(p => !p.isGhost);
  const survivors = people.filter(p => !p.isDead);
  const deaths = gameState.players.filter(p => p.isDead);

  // How each of the dead went, as recorded at elimination (Player.deathCause).
  const causeOf = (p: Player): DeathCause | null => (p.isDead ? p.deathCause ?? null : null);
  const causes = new Map(deaths.map(p => [p.id, causeOf(p)] as const));
  const hanged = deaths.filter(p => causes.get(p.id) === 'trial').length;
  const takenAtNight = deaths.filter(p => causes.get(p.id) === 'night').length;
  const confessed = deaths.filter(p => causes.get(p.id) === 'confession').length;

  // Plain status words for each row (the old titles, said plainly).
  const statusOf = (p: Player): string => {
    const cause = causes.get(p.id);
    const how = cause === 'trial' ? ', hanged at trial'
      : cause === 'night' ? ', taken in the night'
      : cause === 'confession' ? ', died confessing' : '';
    if (losers.includes(p.id)) return p.isDead ? `last soul claimed, died${how}` : 'last soul claimed by the coven';
    // The witch team is everyone who ever held a Witch card (R8.4). Someone who passed theirs on in a
    // Conspiracy is still on it, but it was the card that was turned up, not them: say so.
    const witchCards = p.cards.filter(c => c.type === CardType.WITCH);
    const passedOn = p.hasRevealedWitch && witchCards.length === 0;
    // Small game: a shown Witch card ends the game without killing its holder (R12.8).
    const shown = witchCards.some(c => c.isRevealed);
    if (p.isGhost) {
      if (p.isDead) return `ghost seat${how || ', eliminated'}`;
      if (passedOn) return 'ghost seat, passed the Witch card on';
      if (p.hasRevealedWitch) return shown ? 'ghost seat, found out' : 'ghost seat, never found out';
      return 'ghost seat, cards only';
    }
    if (passedOn) return p.isDead ? `passed the Witch card on${how || ', died'}` : 'passed the Witch card on, never found out';
    if (p.hasRevealedWitch) return p.isDead ? `found out${how || ', died'}` : shown ? 'found out' : 'never found out';
    if (!p.isDead && p.cards.some(c => c.type === CardType.CONSTABLE)) return 'kept the watch, lived';
    if (!p.isDead) return 'lived';
    return `died innocent${how}`;
  };

  const rowOf = (p: Player, coven: boolean): NameRollRow => ({
    id: p.id,
    // Ghost seats are already named "Ghost" / "Ghost 1": don't say it twice.
    name: p.isGhost && !/ghost/i.test(p.name) ? `${p.name} (ghost)` : p.name,
    dead: p.isDead,
    status: statusOf(p),
    tone: 'plain',
    pips: (
      <RolePip
        role={coven ? CardType.WITCH : p.cards.some(c => c.type === CardType.CONSTABLE) ? CardType.CONSTABLE : CardType.NOT_A_WITCH}
        size={20}
      />
    ),
  });

  // Most falsely accused (most fake picks at night) - public at game over. Ties share the award.
  const fakeVoteEntries = Object.entries(gameState.fakeVotes) as [string, number][];
  const totalFakeVotes = fakeVoteEntries.reduce((sum, [, v]) => sum + v, 0);
  const mostPicks = fakeVoteEntries.reduce((m, [, v]) => Math.max(m, v), 0);
  const mostSuspicious = mostPicks > 0
    ? fakeVoteEntries.filter(([, v]) => v === mostPicks)
        .map(([id]) => gameState.players.find(p => p.id === id))
        .filter((p): p is Player => !!p)
    : [];

  const days = Math.max(1, gameState.turnCounter);
  const townPeople = townTeam.filter(p => !p.isGhost);
  const townAlive = townPeople.filter(p => !p.isDead).length;
  const townDead = townPeople.length - townAlive;
  const townGhosts = townTeam.length - townPeople.length;
  const townCount = [
    townAlive > 0 ? `${townAlive} living` : '',
    townDead > 0 ? `${townDead} dead` : '',
    townGhosts > 0 ? plural(townGhosts, 'ghost seat', 'ghost seats') : '',
  ].filter(Boolean).join(', ');

  const livedToSee = (alive: number, of: number) =>
    alive === 0 ? 'No one lived to see it.'
      : alive === of ? (of === 1 ? 'They lived to see it.' : of === 2 ? 'Both lived to see it.' : `All ${numberWord(of)} lived to see it.`)
        : `${capital(numberWord(alive))} of ${numberWord(of)} lived to see it.`;
  // The town wins on the last Witch CARD turned up (R10.1, R12.8), not on finding every person who
  // ever held one: a witch who passed the card on in a Conspiracy can live unexposed to the end.
  const witchCardCount = gameState.players.reduce((n, p) => n + p.cards.filter(c => c.type === CardType.WITCH).length, 0);
  const lede = townWins
    ? `${witchCardCount === 1 ? 'The Witch card was turned up on' : 'Every Witch card was turned up by'} the ${ordinalWord(days)} day. ${livedToSee(survivors.length, people.length)}`
    : `The candle went out on the ${ordinalWord(days)} day. ${townAlive === 0
      ? 'No one who stood with the town lived to see it.'
      : `${capital(numberWord(townAlive))} of the town lived to see it.`}`;

  // The record, oldest first (it reads as the story of the game), without connection noise.
  const record = recordEntries(gameState.logs).slice().reverse();
  const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  return (
    <div className="go-wrap">
      <style>{STYLES}</style>

      <div className="go-verdict">
        {townWins ? <DawnMark /> : <SnuffedMark />}
        <h1 className="go-h1">{townWins ? 'The town wins.' : 'The witches have taken Salem.'}</h1>
      </div>
      <p className="go-lede">{lede}</p>

      <div className="go-sec">
        <span className="oc-label">The coven</span>
        <small>{plural(witchTeam.length, 'witch', 'witches')}</small>
      </div>
      {witchTeam.length > 0 ? (
        <NameRoll rows={witchTeam.map(p => rowOf(p, true))} aria-label="The coven" />
      ) : (
        <p className="go-empty">No one was revealed as a witch.</p>
      )}

      <div className="go-sec">
        <span className="oc-label">The town</span>
        <small>{townCount}</small>
      </div>
      <NameRoll rows={townTeam.map(p => rowOf(p, false))} aria-label="The town" />

      <Ledger
        className="go-ledger"
        rows={[
          { label: 'Days the court sat', value: gameState.turnCounter },
          { label: 'Hanged at trial', value: hanged },
          { label: 'Taken in the night', value: takenAtNight },
          ...(confessed > 0 ? [{ label: 'Died confessing', value: confessed }] : []),
          { label: 'Still living', value: survivors.length },
        ]}
      />

      {totalFakeVotes > 0 && mostSuspicious.length > 0 && (
        <div className="go-award">
          <WaxSeal size={34} stamp={showConfetti} delay={300} />
          <p>
            <em>Most suspicious looking</em>
            <b>{andList(mostSuspicious.map(p => p.name))}</b>
            {`, picked ${times(mostPicks)}${mostSuspicious.length > 1 ? ' each' : ''} at night by townsfolk whose picks counted for nothing.`}
            {totalFakeVotes > mostPicks * mostSuspicious.length && ` ${capital(numberWord(totalFakeVotes))} such picks in all.`}
          </p>
        </div>
      )}

      {record.length > 0 && (
        <details className="go-record">
          <summary>The full record <small>{plural(record.length, 'entry', 'entries')}</small></summary>
          <div className="oc-rec-list">
            <ol>
              {record.map(l => (
                <li key={l.id}>
                  <span>{recordText(l.message)}</span>
                  <time dateTime={new Date(l.timestamp).toISOString()}>{time(l.timestamp)}</time>
                </li>
              ))}
            </ol>
          </div>
        </details>
      )}

      {!host && (
        <StageActions zone="screen">
          <Button variant="primary" onClick={playAgain}>Play again</Button>
        </StageActions>
      )}
    </div>
  );
};

export default GameOver;
