import React from 'react';
import { GameState, Player, CardType } from '../types';
import { NIGHT_KILL_MESSAGES, WITCH_FOUND_MESSAGES, ALL_CARDS_REVEALED_MESSAGES } from '../constants';
import { Button, Ledger, NameRoll, RolePip, WaxSeal } from '../ui';
import type { NameRollRow } from '../ui';
import { clearSession } from '../services/sessionStorage';

export interface GameOverProps {
  gameState: GameState;
  /** True for the first few seconds after the game ends: plays the one celebratory motion (seal stamp). */
  showConfetti: boolean;
}

/* Local styles for this screen only (prefix go-). Motion is transform/opacity only. */
const STYLES = `
.go-wrap { position: relative; padding-bottom: 8px; }
.go-dawn { position: fixed; left: 0; right: 0; top: 0; height: 46vh; pointer-events: none; z-index: 0;
  background: linear-gradient(180deg, rgba(201,207,200,.13) 0%, rgba(201,207,200,.05) 45%, rgba(201,207,200,0) 100%); }
.go-wrap > :not(.go-dawn):not(style):not(.go-actions) { position: relative; z-index: 1; }
.go-verdict { display: flex; align-items: flex-end; gap: 12px; margin-top: 18px; }
.go-mark { flex: none; width: 40px; height: 132px; color: var(--oc-ash); }
.go-mark svg { width: 100%; height: 100%; overflow: visible; }
.go-smoke path { fill: none; stroke: #B8AA92; stroke-linecap: round; opacity: 0; animation: go-rise 6s ease-in infinite; }
.go-smoke path:nth-child(2) { animation-duration: 8s; animation-delay: 2s; }
.go-smoke path:nth-child(3) { animation-duration: 7s; animation-delay: 4s; }
@keyframes go-rise {
  0% { transform: translateY(14px); opacity: 0; }
  20% { opacity: .55; }
  100% { transform: translateY(-26px); opacity: 0; }
}
.go-h1 { font-family: var(--oc-fell); font-weight: 400; font-size: 42px; line-height: 1.02; color: var(--oc-tallow); margin: 0; flex: 1; min-width: 0; }
.go-lede { margin-top: 12px; font-size: var(--oc-fs-body); line-height: 1.45; color: #B5A386; max-width: 36ch; }
.go-sec { display: flex; justify-content: space-between; align-items: baseline; margin-top: 22px; margin-bottom: 2px; }
.go-sec small { font-family: var(--oc-sans); font-size: 14px; color: var(--oc-ash); font-variant-numeric: lining-nums; }
.go-empty { font-size: 15px; color: var(--oc-ash); padding: 10px 2px; border-bottom: 1px solid var(--oc-rule); }
.go-ledger { margin-top: 22px; }
.go-award { margin-top: 22px; display: flex; gap: 12px; align-items: flex-start; }
.go-award p { margin: 0; font-size: 15px; line-height: 1.45; color: var(--oc-ash); }
.go-award em { display: block; font-family: var(--oc-fell); font-style: italic; font-size: 18px; color: var(--oc-tallow); margin-bottom: 2px; }
.go-record { margin-top: 22px; border-top: 1px solid var(--oc-rule); }
.go-record summary { cursor: pointer; min-height: 48px; display: flex; align-items: center; font-family: var(--oc-fell); font-style: italic; font-size: 18px; color: var(--oc-ash); list-style: none; }
.go-record summary::-webkit-details-marker { display: none; }
.go-record summary::after { content: "+"; margin-left: auto; font-family: var(--oc-sans); font-style: normal; font-size: 22px; color: var(--oc-ash); }
.go-record[open] summary::after { content: "\\2013"; }
.go-record ol { list-style: none; margin: 0; padding: 0 0 8px; max-height: 260px; overflow-y: auto; }
.go-record li { font-size: 15px; line-height: 1.4; color: var(--oc-ash); padding: 5px 0; border-bottom: 1px solid #1F1710; }
.go-actions { position: sticky; bottom: calc(-1 * var(--oc-s4)); z-index: 2; margin: 22px calc(-1 * var(--oc-gutter)) 0; padding: 14px var(--oc-gutter) calc(var(--oc-s4) + 4px);
  background: linear-gradient(180deg, rgba(7,5,4,0), var(--oc-ground-end) 22px); }
/* The host already has the same reload action in the stage's bottom band: don't show it twice. */
.oc-stage:has(.oc-stage__actions .oc-btn) .go-actions { display: none; }
@media (prefers-reduced-motion: reduce) { .go-smoke path { animation: none !important; opacity: .35; } }
@media (max-width: 370px) { .go-h1 { font-size: 36px; } }
`;

/** Snuffed stub with smoke rising in its own column, beside (never through) the headline. */
const SnuffedMark: React.FC = () => (
  <span className="go-mark" aria-hidden="true">
    <svg viewBox="0 0 40 132">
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
  <span className="go-mark" aria-hidden="true" style={{ color: '#C9CFC8' }}>
    <svg viewBox="0 0 40 132">
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity=".75">
        <path d="M20 84 V74 M8 92 L3 87 M32 92 L37 87 M11 86 L7 79 M29 86 L33 79" />
      </g>
      <path d="M6 116 A14 14 0 0 1 34 116 Z" fill="currentColor" opacity=".85" />
      <path d="M0 117 H40" stroke="currentColor" strokeWidth="1.6" opacity=".6" />
      <path d="M6 124 H34 M12 130 H28" stroke="currentColor" strokeWidth="1.2" opacity=".35" />
    </svg>
  </span>
);

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const ordinal = (n: number) => ORDINALS[n - 1] ?? `${n}th`;

const fills = (templates: string[], name: string) => templates.map(t => t.replace('{name}', name));

/** Game over: verdict, coven vs town, ledger, most suspicious, full record, play again. */
export const GameOver: React.FC<GameOverProps> = ({ gameState, showConfetti }) => {
  const townWins = gameState.winner
    ? gameState.winner === 'TOWN_WIN'
    : gameState.logs.some(l => l.message === 'Town Win!');
  const losers = gameState.losers || [];
  // The last Townsperson converted by Conspiracy loses (current rules) - not listed with the Coven.
  const witchTeam = gameState.players.filter(p => p.hasRevealedWitch && !losers.includes(p.id));
  const townTeam = gameState.players.filter(p => !p.hasRevealedWitch || losers.includes(p.id));
  const survivors = gameState.players.filter(p => !p.isDead);
  const deaths = gameState.players.filter(p => p.isDead);

  // How each of the dead went, read back from the record (display only).
  const causeOf = (p: Player): 'trial' | 'night' | null => {
    if (!p.isDead) return null;
    const night = new Set([...fills(NIGHT_KILL_MESSAGES, p.name), `${p.name} had all their cards revealed and has been eliminated!`]);
    const trial = new Set([...fills(WITCH_FOUND_MESSAGES, p.name), ...fills(ALL_CARDS_REVEALED_MESSAGES, p.name)]);
    for (const l of gameState.logs) {
      if (night.has(l.message)) return 'night';
      if (trial.has(l.message)) return 'trial';
    }
    return null;
  };
  const causes = new Map(deaths.map(p => [p.id, causeOf(p)] as const));
  const hanged = deaths.filter(p => causes.get(p.id) === 'trial').length;
  const takenAtNight = deaths.filter(p => causes.get(p.id) === 'night').length;

  // Plain status words for each row (the old titles, said plainly).
  const statusOf = (p: Player): string => {
    const cause = causes.get(p.id);
    const how = cause === 'trial' ? ', hanged at trial' : cause === 'night' ? ', taken in the night' : '';
    if (losers.includes(p.id)) return p.isDead ? `last soul claimed, died${how}` : 'last soul claimed by the coven';
    if (p.hasRevealedWitch) {
      // Small game: a shown Witch card ends the game without killing its holder (R12.8).
      const shown = p.cards.some(c => c.type === CardType.WITCH && c.isRevealed);
      return p.isDead ? `found out${how || ', died'}` : shown ? 'found out' : 'never found out';
    }
    if (!p.isDead && p.cards.some(c => c.type === CardType.CONSTABLE)) return 'kept the watch, lived';
    if (!p.isDead) return 'lived';
    return `died innocent${how}`;
  };

  const rowOf = (p: Player, coven: boolean): NameRollRow => ({
    id: p.id,
    name: p.isGhost ? `${p.name} (ghost)` : p.name,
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

  // Find most falsely accused (most fake votes) - available to all players
  const fakeVoteEntries = Object.entries(gameState.fakeVotes) as [string, number][];
  const mostFakeVotes = fakeVoteEntries.sort((a, b) => b[1] - a[1])[0];
  const mostSuspicious = mostFakeVotes ? gameState.players.find(p => p.id === mostFakeVotes[0]) : null;
  const totalFakeVotes = fakeVoteEntries.reduce((sum, [, v]) => sum + v, 0);

  const days = Math.max(1, gameState.turnCounter);
  const townAlive = townTeam.filter(p => !p.isDead).length;

  return (
    <div className="go-wrap">
      <style>{STYLES}</style>
      {townWins && <div className="go-dawn" aria-hidden="true" />}

      <div className="go-verdict">
        {townWins ? <DawnMark /> : <SnuffedMark />}
        <h1 className="go-h1">{townWins ? 'Dawn over Salem. The town wins.' : 'The witches have taken Salem.'}</h1>
      </div>
      <p className="go-lede">
        {townWins
          ? `Every witch was found out by day ${days}. ${survivors.length} of ${gameState.players.length} lived to see it.`
          : `The candle went out on the ${ordinal(days)} day. ${townAlive === 0 ? 'No one who stood with the town lived to see it.' : `${townAlive} of the town lived to see it.`}`}
      </p>

      <div className="go-sec">
        <span className="oc-label">The coven</span>
        <small>{witchTeam.length} {witchTeam.length === 1 ? 'witch' : 'witches'}</small>
      </div>
      {witchTeam.length > 0 ? (
        <NameRoll rows={witchTeam.map(p => rowOf(p, true))} aria-label="The coven" />
      ) : (
        <p className="go-empty">No one was revealed as a witch.</p>
      )}

      <div className="go-sec">
        <span className="oc-label">The town</span>
        <small>{townAlive} living, {townTeam.length - townAlive} dead</small>
      </div>
      <NameRoll rows={townTeam.map(p => rowOf(p, false))} aria-label="The town" />

      <Ledger
        className="go-ledger"
        rows={[
          { label: 'Days the court sat', value: gameState.turnCounter },
          { label: 'Hanged at trial', value: hanged },
          { label: 'Taken in the night', value: takenAtNight },
          { label: 'Still living', value: survivors.length },
        ]}
      />

      {totalFakeVotes > 0 && mostSuspicious && (
        <div className="go-award">
          <WaxSeal size={34} stamp={showConfetti} delay={300} />
          <p>
            <em>Most suspicious looking</em>
            {mostSuspicious.name}, picked {mostFakeVotes[1]} time{mostFakeVotes[1] > 1 ? 's' : ''} at night by townsfolk whose picks counted for nothing.
            {' '}{totalFakeVotes} such pick{totalFakeVotes > 1 ? 's' : ''} in all.
          </p>
        </div>
      )}

      <details className="go-record">
        <summary>The full record</summary>
        <ol>
          {gameState.logs.map(log => (
            <li key={log.id}>{log.message}</li>
          ))}
        </ol>
      </details>

      <div className="go-actions">
        <Button variant="primary" onClick={() => { clearSession(); window.location.reload(); }}>
          Play again
        </Button>
      </div>
    </div>
  );
};

export default GameOver;
