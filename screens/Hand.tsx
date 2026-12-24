import React, { useEffect, useRef, useState } from 'react';
import { GamePhase, CardType } from '../types';
import type { Card } from '../types';
import type { ScreenProps } from './common';
import { Peek, PeekStripFace, TryalCard, TryalFace, TryalBack, BlackCatToken, Button, tryalName } from '../ui';

export interface HandProps extends Pick<ScreenProps,
  'gameState' | 'myPlayerId' | 'myPlayer' | 'myHand' | 'isDarkMode' | 'sendAction'> {
  showMyHand: boolean;
  setShowMyHand: (v: boolean) => void;
}

/**
 * Which side you are on, read only while the strip is held. Every role gets exactly two lines in
 * the same face and size, each 23-25 characters, so a held strip has the same shape for everyone
 * (a glance from across the table must not tell a two-line role from a one-line role).
 */
const SIDE_LINES = {
  town: 'You stand with the town.',
  coven: 'You stand with the coven.',
  constable: 'You hold the Constable.',
  plain: 'You hold no secret card.',
  covenKeep: 'Keep it from the court.',
} as const;

const sideLines = (witch: boolean, constable: boolean): [string, string] => [
  witch ? SIDE_LINES.coven : SIDE_LINES.town,
  constable ? SIDE_LINES.constable : witch ? SIDE_LINES.covenKeep : SIDE_LINES.plain,
];

const NUMBER_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];
const TYPE_ORDER: string[] = [CardType.NOT_A_WITCH, CardType.CONSTABLE, CardType.WITCH];

/** "Two Not a Witch cards and the Constable card": repeats counted, never listed five times. */
const summariseCards = (cards: Card[]): string => {
  const counts = new Map<string, number>();
  for (const c of cards) counts.set(String(c.type), (counts.get(String(c.type)) ?? 0) + 1);
  const parts = [...counts.entries()]
    .sort(([a], [b]) => TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b))
    .map(([type, n]) => type === CardType.CONSTABLE && n === 1
      ? `The ${tryalName(CardType.CONSTABLE)} card`
      : `${NUMBER_WORDS[n] ?? n} ${tryalName(type as CardType)} card${n === 1 ? '' : 's'}`);
  const lower = parts.map((p, i) => (i === 0 ? p : p.replace(/^\w+/, w => w.toLowerCase())));
  if (lower.length <= 1) return lower[0] ?? '';
  return `${lower.slice(0, -1).join(', ')} and ${lower[lower.length - 1]}`;
};

const FELL_NOTE: React.CSSProperties = { fontSize: 17, color: 'var(--oc-tallow)', fontStyle: 'italic' };
const STRIP_LINE: React.CSSProperties = { display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };

/** Cards already turned before the court. Public, so plain: cards in a row, the caption under them. */
const ShownToCourt: React.FC<{ cards: Card[]; ruled: boolean }> = ({ cards, ruled }) => (
  <div style={ruled ? { marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--oc-rule)' } : { marginTop: 16 }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
      {cards.map(card => (
        // Four or five fit one row only at the small size, where a seal would overhang its neighbour.
        <TryalCard key={card.id} type={card.type} revealed size={cards.length > 3 ? 'xs' : 'sm'} sealed={cards.length <= 3} noFlip />
      ))}
    </div>
    <p className="oc-small" style={{ margin: '12px 0 0' }}>
      <span className="oc-fell" style={FELL_NOTE}>Shown to the court.</span>{' '}
      {summariseCards(cards)}, face up for everyone to see.
    </p>
  </div>
);

/**
 * My Tryal cards, "By One Candle". An inline section under every in-game screen (no band
 * contribution: "Show my cards" stays in content, see LAYOUT_SPEC section 8).
 * Face-down cards are dark until held (Peek). Cards turned before the court are shown plainly.
 * Behaviour kept from the original: collapsed by default (showMyHand), hold-to-read side strip,
 * hidden | revealed split, Shuffle (SHUFFLE_HAND, not in Conspiracy or while I'm accused), Hide.
 * With nothing left face down (dead, or watching) there is nothing to open: the public row shows.
 */
export const Hand: React.FC<HandProps> = ({
  gameState, myPlayerId, myPlayer, myHand, sendAction, showMyHand, setShowMyHand,
}) => {
  const hidden = myHand.filter(c => !c.isRevealed);
  const revealed = myHand.filter(c => c.isRevealed);
  const isDead = !!myPlayer?.isDead;
  const watching = myHand.length === 0;
  const allShown = !watching && hidden.length === 0;
  // The Black Cat is placed in secret on the first night. Only the coven's phones know where it is
  // until Day, so drawing it here then would mark a witch who took it. Nobody sees it in the hand
  // before Day (the coven reads it in the night strip).
  const hasCat = !!myPlayer?.hasBlackCat && gameState.phase !== GamePhase.NIGHT_INITIAL_WITCH;

  const isWitch = !!myPlayer?.hasRevealedWitch;
  // The Constable's power lives only while the card is face down (R5.4).
  const isConstable = myHand.some(c => c.type === CardType.CONSTABLE && !c.isRevealed);
  const [sideA, sideB] = sideLines(isWitch, isConstable);

  const isBeingAccused = gameState.pendingAccusation?.targetId === myPlayerId;
  const canShuffle = gameState.phase !== GamePhase.CONSPIRACY && !isBeingAccused;
  const shuffleWhyNot = gameState.phase === GamePhase.CONSPIRACY
    ? 'Your cards stay put while your neighbour draws from them.'
    : isBeingAccused
      ? 'Your cards stay put while you are accused.'
      : '';

  // Nothing face down: an open hand has nothing to hold, so fold it (and drop the dark hand mode).
  useEffect(() => {
    if ((allShown || watching) && showMyHand) setShowMyHand(false);
  }, [allShown, watching, showMyHand, setShowMyHand]);

  // Shuffle feedback, local to this phone only (never logged or broadcast): the engine re-keys
  // every hidden card on a shuffle, so when the ids change after my tap the shuffle has landed.
  const gridRef = useRef<HTMLDivElement>(null);
  const shuffleAsked = useRef(0);
  const [shuffled, setShuffled] = useState(false);
  const hiddenKey = hidden.map(c => c.id).join('|');
  const lastKey = useRef(hiddenKey);
  useEffect(() => {
    if (hiddenKey === lastKey.current) return;
    lastKey.current = hiddenKey;
    if (!shuffleAsked.current || Date.now() - shuffleAsked.current > 8000) return;
    shuffleAsked.current = 0;
    setShuffled(true);
    const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) {
      gridRef.current?.animate?.(
        [{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(4px)' },
         { transform: 'translateX(-2px)' }, { transform: 'none' }],
        { duration: 300, easing: 'ease-out' },
      );
    }
  }, [hiddenKey]);
  useEffect(() => {
    if (!shuffled) return;
    const t = window.setTimeout(() => setShuffled(false), 1600);
    return () => window.clearTimeout(t);
  }, [shuffled]);
  const shuffle = () => {
    if (!canShuffle) return;
    shuffleAsked.current = Date.now();
    setShuffled(false);
    sendAction('SHUFFLE_HAND', {});
  };

  const countLine = watching
    ? 'No cards'
    : allShown
      ? `All ${myHand.length} shown`
      : `${hidden.length} of ${myHand.length} still hidden`;

  return (
    <section
      aria-labelledby="hand-title"
      style={{ marginTop: 32, paddingTop: 20, borderTop: '1px solid var(--oc-rule)' }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 12, rowGap: 4 }}>
        <h2 id="hand-title" className="oc-h2">Your Tryal cards</h2>
        <span className="oc-small oc-sans" style={{ whiteSpace: 'nowrap' }}>{countLine}</span>
      </div>

      {isDead && (
        <p className="oc-small" style={{ marginTop: 10 }}>
          <span className="oc-fell" style={FELL_NOTE}>&dagger; You are dead.</span>{' '}
          You take no more turns. Your cards stay where the court left them.
        </p>
      )}

      {hasCat && (
        <div style={{
          display: 'flex', gap: 14, alignItems: 'center', justifyContent: 'space-between',
          marginTop: 14, padding: '12px 0', borderBottom: '1px solid var(--oc-rule)',
        }}>
          <p className="oc-small" style={{ margin: 0 }}>
            <span className="oc-fell" style={FELL_NOTE}>The Black Cat sits with you.</span>
            <br />
            When Conspiracy is drawn, one of your face-down cards is turned up first.
          </p>
          <BlackCatToken size={58} label="You hold the Black Cat" />
        </div>
      )}

      {watching ? (
        <p className="oc-small" style={{ marginTop: 12 }}>You are watching this game. You hold no Tryal cards.</p>
      ) : allShown ? (
        <ShownToCourt cards={revealed} ruled={false} />
      ) : !showMyHand ? (
        <div style={{ marginTop: 14 }}>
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

          {/* Which side I am on: held, never shown at rest. Same face and same two-line shape for every role. */}
          <Peek
            variant="strip"
            label="Press and hold to read your side"
            hint="Hold here to read your side"
            secret={(
              <PeekStripFace>
                <span style={STRIP_LINE}>{sideA}</span>
                <span style={STRIP_LINE}>{sideB}</span>
              </PeekStripFace>
            )}
          />

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: 12, marginTop: 18 }}>
            <span className="oc-label">Kept close</span>
            <span className="oc-small oc-sans">Only you can read these</span>
          </div>
          {/* Always three across, so a reveal never makes the remaining cards jump in size. */}
          <div
            ref={gridRef}
            style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12, marginTop: 8 }}
          >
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

          {revealed.length > 0 && <ShownToCourt cards={revealed} ruled />}

          <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
            <Button
              variant="quiet"
              onClick={shuffle}
              disabled={!canShuffle}
              aria-describedby={!canShuffle ? 'hand-shuffle-why' : undefined}
              title={!canShuffle ? 'Cannot shuffle while others are selecting from your cards' : 'Shuffle your cards'}
              style={{ flex: 1, minWidth: 0, minHeight: 52, paddingInline: 10 }}
            >
              {shuffled ? 'Shuffled' : 'Shuffle cards'}
            </Button>
            <Button
              variant="quiet"
              onClick={() => setShowMyHand(false)}
              style={{ flex: 1, minWidth: 0, minHeight: 52, paddingInline: 10 }}
            >
              Hide my cards
            </Button>
          </div>
          <span role="status" className="sr-only">{shuffled ? 'Your cards are shuffled.' : ''}</span>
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
