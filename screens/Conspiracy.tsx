import React from 'react';
import { GamePhase } from '../types';
import type { Player } from '../types';
import { Button, TryalBack, BlackCatToken, NameRoll, WaxSeal, Art, StageActions, StageStatus } from '../ui';
import type { NameRollRow } from '../ui';
import type { ScreenProps } from './common';

export type ConspiracyProps = Pick<ScreenProps,
  'gameState' | 'myPlayerId' | 'myPlayer' | 'sendAction' | 'selectedCardId' | 'setSelectedCardId'>;

const CSS = `
.oc-consp { display: flex; flex-direction: column; gap: var(--oc-s5); }
.oc-consp__intro { display: flex; flex-direction: column; gap: var(--oc-s2); }
.oc-consp__kicker { margin: 0; font-family: var(--oc-sans); font-size: var(--oc-fs-small); color: var(--oc-ash); }
.oc-consp__title { overflow-wrap: anywhere; }
.oc-consp__ghost { color: var(--oc-ash); font-style: italic; font-size: var(--oc-fs-label); margin-left: 6px; }
.oc-consp__lede { font-size: var(--oc-fs-small); }

/* Face-down backs: one row up to five, then balanced rows (6 = 3+3, 7 = 4+3), never one orphan. */
.oc-consp__grid { display: grid; grid-template-columns: repeat(var(--cols), minmax(0, var(--card-max, 84px))); gap: 10px; justify-content: start; padding-top: 10px; }
.oc-consp__card {
  position: relative; display: flex; flex-direction: column; align-items: center; gap: 6px;
  min-width: 0; min-height: 44px; padding: 0 0 2px; border: 0; border-radius: 6px; cursor: pointer;
  background: transparent; color: var(--oc-ash-dim);
  font: 500 15px/1 var(--oc-sans); font-variant-numeric: lining-nums;
  -webkit-tap-highlight-color: transparent; touch-action: manipulation;
  transition: transform .15s ease;
}
.oc-consp__back { position: relative; width: 100%; aspect-ratio: 166 / 226; display: block; border-radius: 5px;
  box-shadow: 0 0 0 1px rgba(185,134,47,.38), 0 2px 10px rgba(0,0,0,.55); transition: box-shadow .15s ease; }
.oc-consp__card:focus-visible { outline: 2px solid var(--oc-flame); outline-offset: 3px; }
.oc-consp__card[aria-pressed="true"] { color: var(--oc-flame); transform: translateY(-6px); }
.oc-consp__card[aria-pressed="true"] .oc-consp__back { box-shadow: 0 0 0 2px var(--oc-flame), 0 0 18px rgba(244,181,68,.28); }
.oc-consp__pin { position: absolute; top: -10px; right: -4px; z-index: 1; width: 22px; height: 22px; color: var(--oc-flame); pointer-events: none; }

.oc-consp__done { display: flex; gap: var(--oc-s3); align-items: center; }
.oc-consp__done .oc-h2 { font-size: var(--oc-fs-name); }
.oc-consp__note { display: flex; gap: var(--oc-s3); align-items: center; padding: var(--oc-s3) 0; border-top: 1px solid var(--oc-rule); border-bottom: 1px solid var(--oc-rule); }
.oc-consp__note p { margin: 0; font-size: var(--oc-fs-small); color: var(--oc-ash); line-height: 1.4; }
.oc-consp__note strong { font-family: var(--oc-fell); font-weight: 400; font-size: var(--oc-fs-body); color: var(--oc-tallow); }
.oc-consp__count { font-family: var(--oc-sans); font-variant-numeric: lining-nums; color: var(--oc-ash); font-size: var(--oc-fs-small); }
@media (prefers-reduced-motion: reduce) { .oc-consp__card, .oc-consp__back { transition: none; } .oc-consp__card[aria-pressed="true"] { transform: none; } }
`;

/** Columns for n face-down backs: a single row up to five, then two balanced rows. */
const columnsFor = (n: number) => (n <= 5 ? Math.max(n, 1) : Math.ceil(n / 2));

/**
 * Conspiracy (R8.2): every living player takes one face-down card from their left neighbour.
 * The player's own "Take card" is the band's bottom (thumb) row; the host's Finish control sits
 * above it in the host zone. Nothing here depends on anyone's secret role.
 */
export const Conspiracy: React.FC<ConspiracyProps> = ({
  gameState, myPlayerId, myPlayer, sendAction, selectedCardId, setSelectedCardId,
}) => {
  if (gameState.phase !== GamePhase.CONSPIRACY) return null;

  // Left neighbour = previous alive entity (ghosts included: you can take from a ghost). Mirrors the engine.
  const aliveEntities = gameState.players.filter(p => !p.isDead);
  const leftOf = (id: string): Player | undefined => {
    const i = aliveEntities.findIndex(p => p.id === id);
    if (i === -1 || aliveEntities.length < 2) return undefined;
    const left = aliveEntities[i === 0 ? aliveEntities.length - 1 : i - 1];
    return left && left.id !== id ? left : undefined;
  };
  const faceDown = (p: Player | undefined) => p?.cards.filter(c => !c.isRevealed) ?? [];

  const realPlayers = aliveEntities.filter(p => !p.isGhost);
  // Who must pick: as the engine's conspiracyPickers (a living, real player whose left neighbour has a face-down card).
  const pickers = realPlayers.filter(p => faceDown(leftOf(p.id)).length > 0);
  const catHolder = gameState.players.find(p => p.hasBlackCat && !p.isDead);
  const canPick = !!myPlayer && !myPlayer.isDead && !myPlayer.isGhost;

  const leftNeighbor = leftOf(myPlayerId);
  const hiddenCards = faceDown(leftNeighbor);
  const mySelection = gameState.conspiracySelections.find(s => s.playerId === myPlayerId);
  const hasTaken = (id: string) => gameState.conspiracySelections.some(s => s.playerId === id);
  const taken = pickers.filter(p => hasTaken(p.id)).length;
  // A selection left over from another step (or a card no longer face down) is not a pick here.
  const pickedIndex = hiddenCards.findIndex(c => c.id === selectedCardId);
  const picked = pickedIndex >= 0 ? hiddenCards[pickedIndex] : undefined;
  const leftName = leftNeighbor?.name ?? 'your neighbour';

  const rows: NameRollRow[] = realPlayers.map(p => {
    const has = hasTaken(p.id);
    const picks = pickers.some(q => q.id === p.id);
    const away = !has && picks && !!p.isDisconnected;
    return {
      id: p.id,
      name: p.name,
      you: p.id === myPlayerId,
      status: !picks ? 'Nothing to take' : has ? 'Has taken a card' : away ? 'Away: gets one at random' : 'Still choosing',
      tone: !picks || has ? 'plain' : away ? 'offline' : 'accusing',
      trailing: has ? <WaxSeal size={26} label="Card taken" /> : undefined,
    };
  });

  const lede = (
    <p className="oc-lede oc-consp__lede">
      Everyone takes one face-down card from the player on their left, all at the same moment. You see yours once it is in your hand.
    </p>
  );

  let body: React.ReactNode;
  let band: React.ReactNode = null;

  if (!canPick) {
    body = (
      <div className="oc-consp__intro">
        <h2 id="oc-consp-title" className="oc-h2">The living pass cards</h2>
        <p className="oc-lede">You are out of the game, so you take no card.</p>
      </div>
    );
  } else if (mySelection) {
    body = (
      <div className="oc-consp__done">
        <WaxSeal size={40} stamp label="Card taken" />
        <div className="oc-consp__intro">
          <h2 id="oc-consp-title" className="oc-h2">Your card is taken</h2>
          <p className="oc-consp__count">It reaches your hand when the cards pass.</p>
        </div>
      </div>
    );
    band = <StageStatus>Waiting for the others to take theirs.</StageStatus>;
  } else if (hiddenCards.length === 0) {
    body = (
      <div className="oc-consp__intro">
        <h2 id="oc-consp-title" className="oc-h2">Nothing to take</h2>
        <p className="oc-lede">{leftName} has no face-down cards, so you take none this time.</p>
      </div>
    );
    band = <StageStatus>Waiting for the others to take theirs.</StageStatus>;
  } else {
    body = (
      <div className="oc-consp__intro">
        <p className="oc-consp__kicker">From your left neighbour</p>
        <h2 id="oc-consp-title" className="oc-h2 oc-consp__title">
          Take a card from {leftName}
          {leftNeighbor?.isGhost && !/ghost/i.test(leftName) && <span className="oc-consp__ghost">(ghost)</span>}
        </h2>
        <p className="oc-lede oc-consp__lede">Everyone takes one at the same moment. You see yours once it is in your hand.</p>
        <div
          className="oc-consp__grid"
          role="group"
          aria-label={`${leftName}'s ${hiddenCards.length} face-down cards`}
          style={{ '--cols': columnsFor(hiddenCards.length), '--card-max': hiddenCards.length > 5 ? '68px' : '84px' } as React.CSSProperties}
        >
          {hiddenCards.map((card, idx) => {
            const on = picked?.id === card.id;
            return (
              <button
                key={card.id}
                type="button"
                className="oc-consp__card"
                aria-pressed={on}
                aria-label={`Card ${idx + 1} of ${hiddenCards.length}`}
                onClick={() => setSelectedCardId(card.id)}
              >
                <span className="oc-consp__back"><TryalBack /></span>
                <span aria-hidden="true">{idx + 1}</span>
                {on && <Art.PinArt className="oc-consp__pin" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>
    );
    // Same button on every living phone, enabled or not (same size, same label pattern).
    band = (
      <StageActions zone="screen">
        <Button
          variant="primary"
          disabled={!picked}
          onClick={() => {
            if (!picked) return;
            sendAction('CONSPIRACY_SELECT', { cardId: picked.id });
            setSelectedCardId(null);
          }}
        >
          {picked ? `Take card ${pickedIndex + 1} from ${leftName}` : `Choose one of ${leftName}’s cards`}
        </Button>
      </StageActions>
    );
  }

  return (
    <section className="oc-consp" aria-labelledby="oc-consp-title">
      <style>{CSS}</style>

      {body}
      {band}
      {!canPick || (!mySelection && hiddenCards.length === 0) ? lede : null}

      {catHolder && (
        <div className="oc-consp__note">
          <BlackCatToken size={40} />
          <p>
            <strong>The Black Cat sits with {catHolder.id === myPlayerId ? 'you' : catHolder.name}.</strong><br />
            Before cards pass, whoever drew Conspiracy turns one of {catHolder.id === myPlayerId ? 'your' : 'their'} cards face up.
          </p>
        </div>
      )}

      <div className="oc-consp__intro">
        <p className="oc-label">Who has taken <span className="oc-consp__count">({taken}/{pickers.length})</span></p>
        <NameRoll rows={rows} columns={1} />
      </div>
    </section>
  );
};

export default Conspiracy;
