import React, { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { GamePhase } from '../types';
import { Button, TryalBack, BlackCatToken, NameRoll, WaxSeal, Art } from '../ui';
import type { NameRollRow } from '../ui';
import type { ScreenProps } from './common';

export type ConspiracyProps = Pick<ScreenProps,
  'gameState' | 'myPlayerId' | 'myPlayer' | 'sendAction' | 'selectedCardId' | 'setSelectedCardId'>;

const CSS = `
.oc-consp { display: flex; flex-direction: column; gap: var(--oc-s5); padding-bottom: var(--oc-s4); }
.oc-consp__intro { display: flex; flex-direction: column; gap: var(--oc-s2); }
.oc-consp__from { font-family: var(--oc-sans); font-size: var(--oc-fs-small); color: var(--oc-ash); margin: 0; }
.oc-consp__name { font-family: var(--oc-fell); font-size: var(--oc-fs-name); color: var(--oc-tallow); }
.oc-consp__ghost { color: var(--oc-ash); font-style: italic; font-size: var(--oc-fs-small); font-family: var(--oc-sans); margin-left: 6px; }
.oc-consp__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(88px, 1fr)); gap: var(--oc-s3); }
.oc-consp__card {
  position: relative; display: flex; flex-direction: column; align-items: center; gap: 6px;
  min-height: 44px; padding: 6px; border: 0; border-radius: var(--oc-radius); cursor: pointer;
  background: transparent; color: var(--oc-ash); font-family: var(--oc-sans); font-size: var(--oc-fs-small);
  font-variant-numeric: lining-nums; -webkit-tap-highlight-color: transparent;
  box-shadow: inset 0 0 0 1px transparent; transition: transform .15s ease, box-shadow .15s ease;
}
.oc-consp__back { position: relative; width: 100%; max-width: 96px; aspect-ratio: 166 / 226; display: block; border-radius: 5px; }
.oc-consp__card[aria-pressed="true"] { color: var(--oc-tallow); transform: translateY(-4px); }
.oc-consp__card[aria-pressed="true"] .oc-consp__back { outline: 2px solid var(--oc-flame); outline-offset: 3px; }
.oc-consp__pin { position: absolute; top: -8px; right: 0; z-index: 1; width: 22px; height: 22px; color: var(--oc-flame); pointer-events: none; }
.oc-consp__note { display: flex; gap: var(--oc-s3); align-items: center; padding: var(--oc-s3); border-top: 1px solid var(--oc-rule); border-bottom: 1px solid var(--oc-rule); }
.oc-consp__note p { margin: 0; font-size: var(--oc-fs-small); color: var(--oc-ash); line-height: 1.4; }
.oc-consp__note strong { font-family: var(--oc-fell); font-weight: 400; font-size: var(--oc-fs-body); color: var(--oc-tallow); }
.oc-consp__done { display: flex; gap: var(--oc-s3); align-items: center; }
.oc-consp__done p { margin: 0; }
.oc-consp__count { font-family: var(--oc-sans); font-variant-numeric: lining-nums; color: var(--oc-ash); font-size: var(--oc-fs-small); }
`;

/** Renders children into the stage's bottom action band (falls back to inline if the band is absent). */
const BandAction: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [slot, setSlot] = useState<Element | null>(null);
  const [looked, setLooked] = useState(false);
  useLayoutEffect(() => {
    setSlot(document.querySelector('.oc-stage__actions'));
    setLooked(true);
  }, []);
  if (slot) return createPortal(children, slot);
  return looked ? <div>{children}</div> : null;
};

/** Conspiracy: pick one hidden card from your left neighbour; progress of everyone's picks. */
export const Conspiracy: React.FC<ConspiracyProps> = ({
  gameState, myPlayerId, myPlayer, sendAction, selectedCardId, setSelectedCardId,
}) => {
  if (gameState.phase !== GamePhase.CONSPIRACY) return null;

  const aliveEntities = gameState.players.filter(p => !p.isDead);
  const realPlayers = aliveEntities.filter(p => !p.isGhost);
  const catHolder = gameState.players.find(p => p.hasBlackCat && !p.isDead);
  const canPick = !myPlayer?.isDead && !myPlayer?.isGhost;

  // Left neighbour = previous alive entity (ghosts included: you can take from a ghost).
  const myIndex = aliveEntities.findIndex(p => p.id === myPlayerId);
  let leftIndex = myIndex - 1;
  if (leftIndex < 0) leftIndex = aliveEntities.length - 1;
  const leftNeighbor = aliveEntities[leftIndex];
  const mySelection = gameState.conspiracySelections.find(s => s.playerId === myPlayerId);
  const hiddenCards = leftNeighbor?.cards.filter(c => !c.isRevealed) || [];
  const taken = gameState.conspiracySelections.length;

  const rows: NameRollRow[] = realPlayers.map(p => {
    const has = gameState.conspiracySelections.some(s => s.playerId === p.id);
    return {
      id: p.id,
      name: p.name,
      you: p.id === myPlayerId,
      status: has ? 'Has taken a card' : 'Still choosing',
      tone: has ? 'plain' : 'accusing',
      trailing: has ? <WaxSeal size={26} label="Card taken" /> : undefined,
    };
  });

  return (
    <section className="oc-consp" aria-labelledby="oc-consp-title">
      <style>{CSS}</style>

      <div className="oc-consp__intro">
        <h2 id="oc-consp-title" className="oc-h2">The Conspiracy</h2>
        <p className="oc-lede">
          Everyone takes one face-down card from the player on their left, all at once. You will not see what you took until it is in your hand.
        </p>
      </div>

      {catHolder && (
        <div className="oc-consp__note">
          <BlackCatToken size={44} />
          <p>
            <strong>The Black Cat sits with {catHolder.name}.</strong><br />
            Before cards pass, whoever drew Conspiracy turns one of {catHolder.id === myPlayerId ? 'your' : 'their'} cards face up.
          </p>
        </div>
      )}

      {canPick ? (
        mySelection ? (
          <div className="oc-consp__done" role="status">
            <WaxSeal size={40} stamp label="Card taken" />
            <div>
              <p className="oc-label" style={{ color: 'var(--oc-tallow)' }}>Your card is taken.</p>
              <p className="oc-consp__count">Waiting for the others: {taken} of {realPlayers.length} have taken.</p>
            </div>
          </div>
        ) : (
          <div className="oc-consp__intro">
            <p className="oc-consp__from">
              Take from your left neighbour
              <br />
              <span className="oc-consp__name">{leftNeighbor?.name}</span>
              {leftNeighbor?.isGhost && <span className="oc-consp__ghost">(ghost)</span>}
            </p>
            {hiddenCards.length > 0 ? (
              <>
                <p className="oc-consp__count">
                  {hiddenCards.length} face-down card{hiddenCards.length === 1 ? '' : 's'}. Tap one, then take it.
                </p>
                <div className="oc-consp__grid" role="group" aria-label={`${leftNeighbor?.name}'s face-down cards`}>
                  {hiddenCards.map((card, idx) => {
                    const on = selectedCardId === card.id;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        className="oc-consp__card"
                        aria-pressed={on}
                        aria-label={`Card ${idx + 1}`}
                        onClick={() => setSelectedCardId(card.id)}
                      >
                        <span className="oc-consp__back"><TryalBack /></span>
                        <span>Card {idx + 1}</span>
                        {on && <Art.PinArt className="oc-consp__pin" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="oc-consp__count">{leftNeighbor?.name} has no face-down cards. You have nothing to take.</p>
            )}
            {selectedCardId && (
              <BandAction>
                <Button
                  variant="night-outline"
                  onClick={() => {
                    sendAction('CONSPIRACY_SELECT', { cardId: selectedCardId });
                    setSelectedCardId(null);
                  }}
                >
                  Take card {Math.max(1, hiddenCards.findIndex(c => c.id === selectedCardId) + 1)} from {leftNeighbor?.name}
                </Button>
              </BandAction>
            )}
          </div>
        )
      ) : (
        <p className="oc-lede">You are out of the game, so you take no card. The living are passing cards.</p>
      )}

      <div className="oc-consp__intro">
        <p className="oc-label">Who has taken <span className="oc-consp__count">({taken}/{realPlayers.length})</span></p>
        <NameRoll rows={rows} columns={1} />
      </div>
    </section>
  );
};

export default Conspiracy;
