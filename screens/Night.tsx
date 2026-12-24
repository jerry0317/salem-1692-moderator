import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { GamePhase, Player, CardType } from '../types';
import {
  Button, NameRoll, Peek, PeekStripFace, RecordFact, BlackCatToken, TryalFace, TryalBack, TryalCard,
  WaxSeal, Art,
} from '../ui';
import type { NameRollRow } from '../ui';
import type { ScreenProps } from './common';

export interface NightProps extends ScreenProps {
  /** "Did you know?" line shown to everyone during the blind night steps. */
  currentDisplayFact: string;
  /** Host only: resolve the night (true = target dies). */
  resolveNight: (targetDies: boolean) => void;
}

/* ---------- local layout bits (night only) ---------- */

/** Same fixed height for every role so the held strip never gives anything away. */
const STRIP_HEIGHT = 104;

const Section: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <section className="flex flex-col gap-4 px-4 pt-5 pb-2 mx-auto w-full" style={{ maxWidth: 480 }}>{children}</section>
);

const Heading: React.FC<{ kicker: React.ReactNode; title: React.ReactNode; art?: React.ReactNode }> = ({ kicker, title, art }) => (
  <header className="flex items-start gap-3">
    <div className="flex-1 min-w-0">
      <p className="oc-label" style={{ margin: 0 }}>{kicker}</p>
      <h2 className="oc-h2" style={{ marginTop: 4 }}>{title}</h2>
    </div>
    {art && <div aria-hidden="true" className="shrink-0" style={{ color: 'var(--oc-ash)' }}>{art}</div>}
  </header>
);

/** Quiet bordered note. tone only changes the rule colour, never the text colour. */
const Note: React.FC<{ children: React.ReactNode; tone?: 'plain' | 'lantern' | 'wax' | 'flame'; className?: string }> = ({ children, tone = 'plain', className = '' }) => {
  const rule = tone === 'lantern' ? 'var(--oc-verdigris)' : tone === 'wax' ? 'var(--oc-wax-bright)' : tone === 'flame' ? '#B9862F' : 'var(--oc-oak-line)';
  return (
    <div className={`oc-small ${className}`} style={{ padding: '10px 14px', borderRadius: 'var(--oc-radius)', background: '#0B0805', boxShadow: `inset 0 0 0 1px ${rule}`, color: 'var(--oc-tallow)' }}>
      {children}
    </div>
  );
};

/** Sticky bottom band inside the scroll region, so the main action stays in thumb reach. */
const ActionBar: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div
    className="sticky bottom-0 z-10 mt-2 flex flex-col gap-2"
    style={{ padding: '12px 0', background: 'var(--oc-ground-night, #040302)', boxShadow: '0 -18px 18px -2px var(--oc-ground-night, #040302)' }}
  >
    {children}
  </div>
);

const DeadSpectator: React.FC<{ isHost: boolean; text: string }> = ({ isHost, text }) => (
  <Note>
    <p className="oc-fell" style={{ fontSize: 18, margin: 0 }}>You are dead.</p>
    <p className="oc-small" style={{ margin: '4px 0 0' }}>{isHost ? 'You still keep the record. Use the controls below.' : text}</p>
  </Note>
);

const HostReady: React.FC<{ ready: boolean; readyText?: string; waitText?: string }> = ({ ready, readyText = 'Everyone has chosen.', waitText = 'Still choosing...' }) => (
  <p className="oc-small" style={{ margin: 0 }} role="status">
    <span className="oc-label" style={{ fontSize: 16 }}>For the host: </span>
    <span style={{ color: ready ? 'var(--oc-tallow)' : 'var(--oc-ash)' }}>{ready ? readyText : waitText}</span>
  </p>
);

/**
 * All night steps: initial witch (Black Cat), witch vote, constable, confession, resolution.
 * Renders nothing outside the night phases.
 */
export const Night: React.FC<NightProps> = ({
  gameState, myPlayerId, myPlayer, myHand, isHost, sendAction, advancePhase, resolveNight,
  selectedPlayerId, setSelectedPlayerId, selectedCardId, setSelectedCardId, currentDisplayFact,
}) => {
  const isWitch = myPlayer?.hasRevealedWitch;
  const isConstable = myHand.some(c => c.type === CardType.CONSTABLE && !c.isRevealed); // Power disabled once revealed

  // Name I last sealed this step (sendAction clears the selection). Reset when the step changes.
  const [sealedId, setSealedId] = useState<string | null>(null);
  const [confessNote, setConfessNote] = useState<string | null>(null);
  useEffect(() => { setSealedId(null); setConfessNote(null); }, [gameState.phase, gameState.turnCounter]);

  const nameOf = (id: string | null | undefined) => (id ? gameState.players.find(p => p.id === id)?.name : undefined);
  const confirmed = (gameState.nightConfirmations || []).includes(myPlayerId);
  const alivePlayers = gameState.players.filter(p => !p.isDead && !p.isDisconnected && !p.isGhost);
  const allConfirmed = (gameState.nightConfirmations || []).length === alivePlayers.length;

  const rowsFor = (filter: (p: Player) => boolean): NameRollRow[] =>
    gameState.players.filter(filter).map(p => ({
      id: p.id,
      name: p.name,
      you: p.id === myPlayerId,
      tone: p.isDisconnected ? 'offline' : 'plain',
      status: p.isDisconnected ? 'offline' : p.isGhost ? 'ghost' : undefined,
      // The Black Cat sits face up on the table, so every phone shows it the same way.
      trailing: p.hasBlackCat ? <BlackCatToken size={30} label={`${p.name} holds the Black Cat`} /> : undefined,
    }));

  const NamePick: React.FC<{ filter: (p: Player) => boolean; label: string }> = ({ filter, label }) => {
    const rows = rowsFor(filter);
    return (
      <NameRoll
        rows={rows}
        columns={rows.length > 6 ? 2 : 1}
        onSelect={setSelectedPlayerId}
        selectedId={selectedPlayerId ?? sealedId}
        showMark
        aria-label={label}
      />
    );
  };

  const strip = (secret: React.ReactNode, label: string) => (
    <Peek
      variant="strip"
      label={label}
      hint={<><Art.FlameArt width={14} height={22} style={{ opacity: 0.55 }} />Hold here to see where you stand</>}
      secret={<PeekStripFace>{secret}</PeekStripFace>}
      style={{ height: STRIP_HEIGHT }}
    />
  );

  /* ================= WITCHES (Black Cat + vote) ================= */
  const witchStep = () => {
    const isCat = gameState.phase === GamePhase.NIGHT_INITIAL_WITCH;
    const aliveWitches = gameState.players.filter(p => p.hasRevealedWitch && !p.isDead);
    const otherWitches = aliveWitches.filter(p => p.id !== myPlayerId);
    const allVotes = gameState.witchVotes;
    const myVote = allVotes.find(v => v.voterId === myPlayerId);
    const allVotesSame = allVotes.length > 0 && allVotes.every(v => v.targetId === allVotes[0].targetId);
    const allWitchesVoted = allVotes.length === aliveWitches.length;
    const consensusReached = allVotesSame && allWitchesVoted;

    const covenSecret = (
      <>
        <span>
          {allVotes.length === 0 && (otherWitches.length ? 'The coven has not chosen yet.' : 'You are the coven. Choose alone.')}
          {consensusReached && `The coven agrees: ${allVotes[0].targetName}.`}
          {!allVotesSame && allVotes.length > 1 && 'Your picks differ. Agree on one name.'}
          {allVotes.length > 0 && allVotesSame && !allWitchesVoted && `Waiting on ${aliveWitches.length - allVotes.length} more of the coven.`}
        </span>
        <span className="oc-sans" style={{ fontSize: 14.5, marginTop: 4, color: 'var(--oc-tallow)' }}>
          You: {myVote ? myVote.targetName : 'not yet'}
          {otherWitches.map(w => {
            const v = allVotes.find(x => x.voterId === w.id);
            return <React.Fragment key={w.id}> · {w.name}: {v ? v.targetName : 'not yet'}</React.Fragment>;
          })}
        </span>
      </>
    );
    const townSecret = (
      <>
        <span>You stand with the town.</span>
        <span>Your pick has no effect.</span>
      </>
    );

    const seal = () => {
      if (!selectedPlayerId) return;
      setSealedId(selectedPlayerId);
      if (isWitch) {
        sendAction(isCat ? 'BLACK_CAT' : 'KILL_VOTE', { targetId: selectedPlayerId });
      } else {
        sendAction('NIGHT_CONFIRM', { fakeTargetId: selectedPlayerId });
        setSelectedPlayerId(null);
      }
    };

    return (
      <Section>
        <Heading
          kicker={isCat ? 'The first night' : 'The witching hour'}
          title={isCat ? 'Where does the Black Cat sit?' : 'Choose a name.'}
          art={isCat ? <BlackCatToken size={44} label="The Black Cat" /> : <Art.CrescentArt width={30} height={30} />}
        />
        {myPlayer?.isDead ? (
          <>
            <DeadSpectator isHost={isHost} text="The living make their choices in the dark." />
            <RecordFact>{currentDisplayFact}</RecordFact>
          </>
        ) : (
          <>
            <p className="oc-lede">
              Every phone shows this same screen. Only the witches' choice {isCat ? 'places the Black Cat' : 'is carried out'}, so choose as if yours were.
            </p>
            {strip(isWitch ? covenSecret : townSecret, 'Press and hold to see where you stand')}
            {confirmed && (
              <Note tone="flame">
                Your choice is sealed{sealedId ? `: ${nameOf(sealedId)}` : ''}. You may seal a different name until the host moves on.
              </Note>
            )}
            {/* Witches CAN target themselves (rulebook p.10); everyone sees the same names. */}
            <NamePick filter={p => !p.isDead} label="Choose a name" />
            <RecordFact>{currentDisplayFact}</RecordFact>
          </>
        )}
        {isHost && <HostReady ready={allConfirmed} />}
        {!myPlayer?.isDead && (
          <ActionBar>
            <Button variant="night-outline" icon={<Art.SealArt width={22} height={22} />} disabled={!selectedPlayerId} onClick={seal}>
              {selectedPlayerId ? `Seal my choice: ${nameOf(selectedPlayerId)}` : 'Pick a name to seal'}
            </Button>
          </ActionBar>
        )}
      </Section>
    );
  };

  /* ================= CONSTABLE ================= */
  const constableStep = () => {
    const guardId = gameState.constableGuardId;
    const guardChosen = !!guardId;
    const done = isConstable ? guardChosen : confirmed;

    const constableSecret = !guardChosen ? (
      <>
        <span>You hold the lantern tonight.</span>
        <span className="oc-sans" style={{ fontSize: 14.5, marginTop: 4 }}>
          {gameState.isSmallGameMode ? 'Small game: you may guard yourself, or no one.' : 'Guard one person. Not yourself.'}
        </span>
      </>
    ) : guardId === 'SKIP' ? (
      <span>You chose to guard no one tonight.</span>
    ) : (
      <span>You guard {nameOf(guardId)} tonight.</span>
    );
    const townSecret = (
      <>
        <span>You do not hold the lantern.</span>
        <span>Your pick has no effect.</span>
      </>
    );

    const guard = () => {
      if (!selectedPlayerId) return;
      setSealedId(selectedPlayerId);
      if (isConstable) {
        sendAction('GUARD_VOTE', { targetId: selectedPlayerId });
      } else {
        sendAction('NIGHT_CONFIRM', { fakeTargetId: selectedPlayerId });
        setSelectedPlayerId(null);
      }
    };
    const guardNoOne = () => {
      if (isConstable) sendAction('GUARD_SKIP', {});
      else sendAction('NIGHT_CONFIRM', {});
    };

    return (
      <Section>
        <Heading kicker="The watch" title="Who is guarded tonight?" art={<Art.LanternArt width={34} height={46} style={{ color: 'var(--oc-verdigris)' }} />} />
        {myPlayer?.isDead ? (
          <>
            <DeadSpectator isHost={isHost} text="The Constable decides who to guard." />
            <RecordFact>{currentDisplayFact}</RecordFact>
          </>
        ) : (
          <>
            <p className="oc-lede">
              Every phone shows this same screen. Only the Constable's choice counts: that person cannot die tonight.
            </p>
            {strip(isConstable ? constableSecret : townSecret, 'Press and hold to see where you stand')}
            {done ? (
              <Note tone="lantern">Your choice is sealed{sealedId ? `: ${nameOf(sealedId)}` : ''}. Waiting for the others.</Note>
            ) : (
              /* Constable may guard self only in small game mode (rulebook 2-3 players p.17); same list for everyone. */
              <NamePick
                filter={p => !p.isDead && ((isConstable && gameState.isSmallGameMode) || p.id !== myPlayerId)}
                label="Choose who to guard"
              />
            )}
            <RecordFact>{currentDisplayFact}</RecordFact>
          </>
        )}
        {isHost && <HostReady ready={allConfirmed} />}
        {!myPlayer?.isDead && !done && (
          <ActionBar>
            <Button variant="night-outline" icon={<Art.LanternArt width={18} height={24} />} disabled={!selectedPlayerId} onClick={guard}>
              {selectedPlayerId ? `Guard ${nameOf(selectedPlayerId)}` : 'Pick a name to guard'}
            </Button>
            {gameState.isSmallGameMode && (
              <Button variant="quiet" onClick={guardNoOne}>Guard no one</Button>
            )}
          </ActionBar>
        )}
      </Section>
    );
  };

  /* ================= CONFESSION ================= */
  const confessionStep = () => {
    const guardId = gameState.constableGuardId;
    const hidden = myHand.filter(c => !c.isRevealed);
    const shown = myHand.filter(c => c.isRevealed);
    return (
      <Section>
        <Heading kicker="Before dawn" title="Confess, or keep silent." art={<Art.CrescentArt width={30} height={30} />} />
        {myPlayer?.isDead ? (
          <DeadSpectator isHost={isHost} text="The living decide whether to confess." />
        ) : (
          <>
            <p className="oc-lede">Turn one of your cards face up and you cannot die tonight. A Witch card cannot be confessed.</p>

            {/* Gavel token is public (rulebook p.11) */}
            {guardId && guardId !== 'SKIP' && (
              <Note tone="lantern">
                <span className="oc-fell" style={{ fontSize: 17 }}>{nameOf(guardId)} has the Gavel token.</span>
                <span className="block">They are protected from death tonight.</span>
              </Note>
            )}
            {guardId === 'SKIP' && (
              <Note>
                <span className="oc-fell" style={{ fontSize: 17 }}>The Constable guarded no one.</span>
                <span className="block">No one has the Gavel token tonight.</span>
              </Note>
            )}

            {confirmed ? (
              <Note tone="flame">Your choice is made. Waiting for the hourglass.</Note>
            ) : (
              <>
                <p className="oc-label" style={{ margin: 0 }}>Your face-down cards. Hold one to read it, then pick it.</p>
                <div className="flex flex-wrap gap-3">
                  {hidden.map(card => {
                    const picked = selectedCardId === card.id;
                    return (
                      <div key={card.id} className="flex flex-col items-center gap-2" style={{ width: 92 }}>
                        <Peek
                          variant="card"
                          label="Press and hold to read this card"
                          cover={<TryalBack />}
                          secret={<TryalFace type={card.type} />}
                          style={{ width: 92, aspectRatio: '166 / 226' }}
                        />
                        <button
                          type="button"
                          aria-pressed={picked}
                          onClick={() => {
                            if (card.type === CardType.WITCH) { setConfessNote('That card cannot be confessed. Pick another, or keep silent.'); return; }
                            setConfessNote(null);
                            setSelectedCardId(card.id);
                          }}
                          className="oc-sans w-full"
                          style={{
                            minHeight: 44, borderRadius: 'var(--oc-radius)', background: 'transparent', fontSize: 15,
                            color: picked ? '#F6C866' : 'var(--oc-tallow)',
                            boxShadow: `inset 0 0 0 ${picked ? 2 : 1.5}px ${picked ? '#B9862F' : '#6E5A40'}`,
                          }}
                        >
                          {picked ? 'Picked' : 'Pick'}
                        </button>
                      </div>
                    );
                  })}
                  {shown.map(card => (
                    <div key={card.id} className="flex flex-col items-center gap-2" style={{ width: 92 }}>
                      <TryalCard type={card.type} revealed size="xs" noFlip />
                      <span className="oc-small">Face up</span>
                    </div>
                  ))}
                </div>
                {confessNote && <p className="oc-small" style={{ margin: 0 }} role="status">{confessNote}</p>}
              </>
            )}
          </>
        )}

        {isHost && (
          <Note>
            <HostReady ready={allConfirmed} readyText="Everyone has chosen." waitText="Waiting for confessions..." />
            <p className="oc-small" style={{ margin: '6px 0 10px' }}>Let the hourglass run out, then end the confession period.</p>
            <Button variant="primary" className="w-full" onClick={advancePhase} disabled={!allConfirmed}>{allConfirmed ? 'End confession period' : 'Waiting for everyone to choose'}</Button>
          </Note>
        )}
        {!isHost && <p className="oc-small" style={{ margin: 0 }}>The host ends the confession period when the hourglass runs out.</p>}

        {!myPlayer?.isDead && !confirmed && (
          <ActionBar>
            <Button
              variant="night-outline"
              disabled={!selectedCardId}
              onClick={() => {
                sendAction('SELF_REVEAL', { cardId: selectedCardId });
                setSelectedCardId(null);
              }}
            >
              {selectedCardId ? 'Confess: turn this card face up' : 'Pick a card to confess'}
            </Button>
            <Button variant="quiet" onClick={() => sendAction('CONFESSION_PASS', {})}>Keep silent</Button>
          </ActionBar>
        )}
      </Section>
    );
  };

  /* ================= RESOLUTION ================= */
  const resolutionStep = () => {
    const target = gameState.nightKillTargetId ? gameState.players.find(p => p.id === gameState.nightKillTargetId) : undefined;
    const isProtectedByConstable = !!target && gameState.nightKillTargetId === gameState.constableGuardId;
    const hasConfessed = !!target?.immune;
    const saved = isProtectedByConstable || hasConfessed;

    const Check: React.FC<{ ok: boolean | null; children: React.ReactNode }> = ({ ok, children }) => (
      <li className="flex items-start gap-3" style={{ padding: '10px 0', borderBottom: '1px solid var(--oc-rule)' }}>
        <span aria-hidden="true" className="oc-sans" style={{ width: 20, textAlign: 'center', color: ok ? 'var(--oc-verdigris)' : 'var(--oc-ash)', fontWeight: 700 }}>
          {ok === null ? '?' : ok ? '✓' : '✗'}
        </span>
        <span className="oc-small" style={{ color: ok ? 'var(--oc-tallow)' : 'var(--oc-ash)', fontSize: 16 }}>{children}</span>
      </li>
    );

    return (
      <Section>
        <Heading kicker="The night is over" title={target ? 'The witches came for' : 'The witches chose no one.'} art={<Art.CrescentArt width={30} height={30} />} />
        {target ? (
          <>
            <div className="flex items-center gap-3">
              <WaxSeal size={40} label="On the record" />
              <p className="oc-fell" style={{ fontSize: 30, margin: 0, color: 'var(--oc-tallow)' }}>{target.name}</p>
            </div>
            <ul className="m-0 p-0 list-none">
              <Check ok={isProtectedByConstable}>{isProtectedByConstable ? 'Guarded by the Constable (Gavel token)' : 'Not guarded by the Constable'}</Check>
              <Check ok={hasConfessed}>{hasConfessed ? 'Confessed tonight (turned a card face up)' : 'Did not confess'}</Check>
              <Check ok={null}>Asylum card: check the table</Check>
              <Check ok={null}>Town Hall abilities: check the table</Check>
            </ul>
            {isHost && saved && (
              <Note tone="lantern"><span className="oc-fell" style={{ fontSize: 18 }}>{target.name} is protected and lives.</span></Note>
            )}
            {isHost && !saved && (
              <p className="oc-small" style={{ margin: 0 }}>
                Check the table for an Asylum card or Town Hall ability. Then record whether <b style={{ color: 'var(--oc-tallow)' }}>{target.name}</b> lives or dies.
              </p>
            )}
            {!isHost && <p className="oc-small" style={{ margin: 0 }}>Waiting for the host to record the night.</p>}
            {isHost && (
              <ActionBar>
                {saved ? (
                  <Button variant="primary" onClick={() => resolveNight(false)}>Continue to day</Button>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="quiet" onClick={() => resolveNight(false)}>{target.name} lives</Button>
                    <Button variant="danger" onClick={() => resolveNight(true)}>{target.name} dies</Button>
                  </div>
                )}
              </ActionBar>
            )}
          </>
        ) : (
          <>
            <p className="oc-lede">No one was targeted tonight.</p>
            {!isHost && <p className="oc-small" style={{ margin: 0 }}>Waiting for the host to continue.</p>}
            {isHost && (
              <ActionBar>
                <Button variant="primary" onClick={() => resolveNight(false)}>Continue to day</Button>
              </ActionBar>
            )}
          </>
        )}
      </Section>
    );
  };

  switch (gameState.phase) {
    case GamePhase.NIGHT_INITIAL_WITCH:
    case GamePhase.NIGHT_WITCH_VOTE:
      return witchStep();
    case GamePhase.NIGHT_CONSTABLE:
      return constableStep();
    case GamePhase.NIGHT_CONFESSION:
      return confessionStep();
    case GamePhase.NIGHT_RESOLUTION:
      return resolutionStep();
    default:
      return null;
  }
};

/* ================= 2-3 player night damage overlay ================= */

interface NightDamageOverlayProps {
  gameState: ScreenProps['gameState'];
  myPlayerId: string;
  sendAction: ScreenProps['sendAction'];
}

/** 2-3 player mode: the left neighbour picks 2 of the target's cards to reveal. Global overlay. */
export const NightDamageOverlay: React.FC<NightDamageOverlayProps> = ({ gameState, myPlayerId, sendAction }) => {
  const [nightDamageSelectedCards, setNightDamageSelectedCards] = useState<string[]>([]);
  const sel = gameState.nightDamageSelection;
  if (!sel?.pendingReveal) return null;

  const targetPlayer = gameState.players.find(p => p.id === sel.targetId);
  const chooser = gameState.players.find(p => p.id === sel.chooserId);
  const isChooser = myPlayerId === sel.chooserId;
  const targetHiddenCards = targetPlayer?.cards.filter(c => !c.isRevealed) || [];
  const need = Math.min(2, targetHiddenCards.length);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" style={{ background: 'rgba(2,1,1,.86)' }} role="dialog" aria-modal="true" aria-label="Night attack">
      <div className="w-full flex flex-col gap-4" style={{ maxWidth: 480, padding: '22px 16px calc(16px + env(safe-area-inset-bottom))', background: '#0B0805', boxShadow: 'inset 0 1px 0 #3B2D1F', borderRadius: '10px 10px 0 0' }}>
        <div>
          <p className="oc-label" style={{ margin: 0 }}>In the night</p>
          <h2 className="oc-h2" style={{ marginTop: 4 }}>The witches came for {targetPlayer?.name}.</h2>
        </div>

        {isChooser ? (
          <>
            <p className="oc-lede">
              You sit to {targetPlayer?.name}'s left. Choose <b style={{ color: 'var(--oc-tallow)' }}>{need === 1 ? '1 card' : '2 cards'}</b> of theirs to turn face up.
            </p>
            {targetHiddenCards.length === 0 ? (
              <p className="oc-small">No face-down cards remain.</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-3 justify-center">
                  {targetHiddenCards.map((card, idx) => {
                    const on = nightDamageSelectedCards.includes(card.id);
                    return (
                      <button
                        key={card.id}
                        type="button"
                        aria-pressed={on}
                        aria-label={`Face-down card ${idx + 1}`}
                        onClick={() => {
                          if (on) setNightDamageSelectedCards(nightDamageSelectedCards.filter(id => id !== card.id));
                          else if (nightDamageSelectedCards.length < 2) setNightDamageSelectedCards([...nightDamageSelectedCards, card.id]);
                        }}
                        style={{ position: 'relative', overflow: 'hidden', width: 72, aspectRatio: '166 / 226', borderRadius: 6, padding: 0, background: 'transparent', outline: on ? '2.5px solid #B9862F' : 'none', outlineOffset: 3 }}
                      >
                        <TryalBack />
                      </button>
                    );
                  })}
                </div>
                <p className="oc-small text-center" style={{ margin: 0 }} role="status">
                  Chosen: {nightDamageSelectedCards.length} of {need}
                </p>
                <Button
                  variant="danger"
                  disabled={nightDamageSelectedCards.length < need}
                  onClick={() => {
                    if (nightDamageSelectedCards.length > 0) {
                      sendAction('NIGHT_DAMAGE_SELECT', { cardIds: nightDamageSelectedCards });
                      setNightDamageSelectedCards([]);
                    }
                  }}
                >
                  Turn these cards face up
                </Button>
              </>
            )}
          </>
        ) : (
          <p className="oc-lede">{chooser?.name} is choosing which of {targetPlayer?.name}'s cards to turn face up.</p>
        )}
      </div>
    </div>,
    document.body
  );
};

export default Night;
