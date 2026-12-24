import React from 'react';
import { GamePhase, CardType } from '../types';
import type { ScreenProps } from './common';
import { Peek, PeekStripFace, TryalCard, TryalFace, TryalBack, BlackCatToken, Button, tryalName } from '../ui';

export interface HandProps extends Pick<ScreenProps,
  'gameState' | 'myPlayerId' | 'myPlayer' | 'myHand' | 'isDarkMode' | 'sendAction'> {
  showMyHand: boolean;
  setShowMyHand: (v: boolean) => void;
}

/** Plain-language line for the side you are on. Same length class and colour for every role. */
const SIDE_LINE: Record<string, string> = {
  'Witch Team': 'You are with the witches.',
  'Constable': 'You hold the Constable. You are not a witch.',
  'Town': 'You are not a witch.',
  'Spectator': 'You hold no cards.',
};

/**
 * My Tryal cards, "By One Candle".
 * Face-down cards are dark until held (Peek). Cards turned before the court are shown plainly.
 * Behaviour kept from the original: collapsed by default (showMyHand), role readout,
 * hidden | revealed split, Shuffle (SHUFFLE_HAND, not in Conspiracy or while I'm accused), Hide.
 */
export const Hand: React.FC<HandProps> = ({
  gameState, myPlayerId, myPlayer, myHand, sendAction, showMyHand, setShowMyHand,
}) => {
  const getMyRole = () => {
      if (!myHand.length) return 'Spectator';
      if (myPlayer?.hasRevealedWitch) return 'Witch Team';
      if (myHand.some(c => c.type === CardType.CONSTABLE)) return 'Constable';
      return 'Town';
  };

  const hidden = myHand.filter(c => !c.isRevealed);
  const revealed = myHand.filter(c => c.isRevealed);
  const isDead = !!myPlayer?.isDead;
  const hasCat = !!myPlayer?.hasBlackCat;

  const isBeingAccused = gameState.pendingAccusation?.targetId === myPlayerId;
  const canShuffle = gameState.phase !== GamePhase.CONSPIRACY && !isBeingAccused;
  const shuffleWhyNot = gameState.phase === GamePhase.CONSPIRACY
    ? 'Your cards stay put while your neighbour draws from them.'
    : isBeingAccused
      ? 'Your cards stay put while you are accused.'
      : '';

  // Grid for the face-down cards: 2 across, 3 across for big hands. Stays inside 360px.
  const cols = hidden.length > 4 ? 3 : 2;

  const countLine = myHand.length
    ? `${hidden.length} of ${myHand.length} still hidden`
    : 'No cards';

  return (
    <section
      aria-labelledby="hand-title"
      style={{ marginTop: 32, paddingTop: 20, borderTop: '1px solid var(--oc-rule)' }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
        <h2 id="hand-title" className="oc-h2">Your Tryal cards</h2>
        <span className="oc-small oc-sans" style={{ whiteSpace: 'nowrap' }}>{countLine}</span>
      </div>

      {isDead && (
        <p className="oc-small" style={{ marginTop: 10 }}>
          <span className="oc-fell" style={{ fontSize: 17, color: 'var(--oc-tallow)', fontStyle: 'italic' }}>
            &dagger; You are dead.
          </span>{' '}
          You take no more turns. Your cards stay where the court left them.
        </p>
      )}

      {hasCat && (
        <div style={{
          display: 'flex', gap: 14, alignItems: 'center', justifyContent: 'space-between',
          marginTop: 14, padding: '12px 0', borderBottom: '1px solid var(--oc-rule)',
        }}>
          <p className="oc-small" style={{ margin: 0 }}>
            <span className="oc-fell" style={{ fontSize: 17, color: 'var(--oc-tallow)', fontStyle: 'italic' }}>
              The Black Cat sits with you.
            </span>
            <br />
            When Conspiracy is drawn, one of your face-down cards is turned up first.
          </p>
          <BlackCatToken size={58} label="You hold the Black Cat" />
        </div>
      )}

      {!showMyHand ? (
        <div style={{ marginTop: 16 }}>
          <p className="oc-lede" style={{ marginBottom: 14 }}>
            Your cards are face down. Open them, then press and hold one to read it. Lift your thumb and it goes dark.
          </p>
          <Button variant="quiet" onClick={() => setShowMyHand(true)} style={{ width: '100%', minHeight: 52 }}>
            Show my cards
          </Button>
        </div>
      ) : (
        <div style={{ marginTop: 12 }}>
          <p className="oc-small" style={{ margin: '0 0 12px' }}>
            Press and hold a card to bring the candle close. Lift your thumb and it goes dark.
          </p>

          {/* Which side I am on: held, never shown at rest. Same face for every role. */}
          <Peek
            variant="strip"
            label="Press and hold to read your side"
            hint="Hold here to read your side"
            secret={<PeekStripFace>{SIDE_LINE[getMyRole()] ?? SIDE_LINE.Town}</PeekStripFace>}
          />

          {hidden.length > 0 && (
            <>
              <div style={{
                display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                gap: 12, marginTop: 16,
              }}>
                {hidden.map((card, i) => (
                  <Peek
                    key={card.id}
                    variant="card"
                    label={`Press and hold to read hidden card ${i + 1}`}
                    cover={<TryalBack />}
                    secret={<TryalFace type={card.type} />}
                    style={{ width: '100%', aspectRatio: '166 / 226' }}
                  />
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 10 }}>
                <span className="oc-label">Kept close</span>
                <span className="oc-small oc-sans">Only you can read these</span>
              </div>
            </>
          )}

          {revealed.length > 0 && (
            <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--oc-rule)' }}>
              <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, flex: 'none', maxWidth: '60%' }}>
                  {revealed.map(card => (
                    <TryalCard key={card.id} type={card.type} revealed size="sm" sealed noFlip />
                  ))}
                </div>
                <div className="oc-small" style={{ paddingTop: 2 }}>
                  <p style={{ margin: 0 }}>
                    <span className="oc-fell" style={{ fontSize: 17, color: 'var(--oc-tallow)', fontStyle: 'italic' }}>
                      Shown to the court
                    </span>
                  </p>
                  <p style={{ margin: '6px 0 0' }}>
                    {revealed.map(c => tryalName(c.type)).join(', ')}. Turned face up before the court.{' '}
                    Everyone can see {revealed.length === 1 ? 'it' : 'them'}.
                  </p>
                </div>
              </div>
            </div>
          )}

          {myHand.length === 0 && (
            <p className="oc-small" style={{ marginTop: 16 }}>You are watching this game. You hold no Tryal cards.</p>
          )}

          <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
            <Button
              variant="quiet"
              onClick={() => canShuffle && sendAction('SHUFFLE_HAND', {})}
              disabled={!canShuffle}
              aria-describedby={!canShuffle ? 'hand-shuffle-why' : undefined}
              title={!canShuffle ? "Cannot shuffle while others are selecting from your cards" : "Shuffle your cards"}
              style={{ flex: 1, minHeight: 52 }}
            >
              Shuffle my cards
            </Button>
            <Button
              variant="quiet"
              onClick={() => setShowMyHand(false)}
              style={{ flex: 1, minHeight: 52 }}
            >
              Hide my cards
            </Button>
          </div>
          {!canShuffle && (
            <p id="hand-shuffle-why" className="oc-small" style={{ marginTop: 8 }}>
              {shuffleWhyNot}
            </p>
          )}
        </div>
      )}
    </section>
  );
};

export default Hand;
