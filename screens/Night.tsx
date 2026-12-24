import React, { useEffect, useState } from 'react';
import { GamePhase, Player, CardType } from '../types';
import {
  Button, NameRoll, Peek, PeekStripFace, RecordFact, BlackCatToken, TryalFace, TryalBack, TryalCard,
  WaxSeal, Art, Sheet, StageActions, StageStatus, BandRow,
} from '../ui';
import type { NameRollRow } from '../ui';
import type { ScreenProps } from './common';
import { nightWaiting } from '../logic/rules';

export interface NightProps extends ScreenProps {
  /** The "From the record" fact for this step (App picks it from public state, so every phone shows the same one). */
  currentDisplayFact: string;
  /** Host only: resolve the night (true = target dies). */
  resolveNight: (targetDies: boolean) => void;
  /**
   * Host only, NIGHT_CONFESSION: how many connected living players have not yet confessed or kept
   * silent, counted by App from the authoritative state with nightWaiting(). When omitted,
   * Night counts from `gameState` with the same membership check.
   */
  confessionWaitingFor?: number;
  /**
   * Host only, NIGHT_CONFESSION: an extra host button (App's "Move on without them") shown beside
   * End confession period in the same band row. Pass it here, not to HostControls, in this step:
   * the host zone takes one contribution.
   */
  confessionHostSecondary?: React.ReactNode;
}

/* ---------- local layout bits (night only) ---------- */

/**
 * Same fixed height for every role so the held strip never gives anything away (--oc-strip-h in
 * ui/theme.css: a little shorter on short phones, still room for a lead line and two detail lines).
 */
const STRIP_HEIGHT = 'var(--oc-strip-h, 104px)';

/**
 * What a held strip says: always a Fell lead line and a sans detail line, for every role and
 * state, so the strip's shape seen over a shoulder never tells roles apart.
 */
const StripLines: React.FC<{ lead: React.ReactNode; detail: React.ReactNode }> = ({ lead, detail }) => (
  <>
    <span>{lead}</span>
    <span className="oc-sans" style={{ fontSize: 14.5, marginTop: 4, color: 'var(--oc-tallow)' }}>{detail}</span>
  </>
);

/* The stage's inner column is the only width wrapper: no side padding here. */
const Section: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <section className="flex flex-col gap-4 pt-2 pb-2 w-full">{children}</section>
);

const Heading: React.FC<{ kicker: React.ReactNode; title: React.ReactNode; art?: React.ReactNode }> = ({ kicker, title, art }) => (
  <header className="flex items-start gap-3">
    <div className="flex-1 min-w-0">
      <p className="oc-label" style={{ margin: 0 }}>{kicker}</p>
      <h2 className="oc-h2" style={{ marginTop: 4, textWrap: 'balance' } as React.CSSProperties}>{title}</h2>
    </div>
    {art && <div aria-hidden="true" className="shrink-0" style={{ color: 'var(--oc-ash)' }}>{art}</div>}
  </header>
);

/** Quiet bordered note. tone only changes the rule colour, never the text colour. */
const Note: React.FC<{ children: React.ReactNode; tone?: 'plain' | 'lantern' | 'wax' | 'flame'; role?: string }> = ({ children, tone = 'plain', role }) => {
  const rule = tone === 'lantern' ? 'var(--oc-verdigris)' : tone === 'wax' ? 'var(--oc-wax-bright)' : tone === 'flame' ? '#B9862F' : 'var(--oc-oak-line)';
  return (
    <div className="oc-small" role={role} style={{ padding: '10px 14px', borderRadius: 'var(--oc-radius)', background: '#0B0805', boxShadow: `inset 0 0 0 1px ${rule}`, color: 'var(--oc-tallow)' }}>
      {children}
    </div>
  );
};

const DeadSpectator: React.FC<{ isHost: boolean; text: string }> = ({ isHost, text }) => (
  <Note>
    <p className="oc-fell" style={{ fontSize: 18, margin: 0 }}>You are dead.</p>
    <p className="oc-small" style={{ margin: '4px 0 0' }}>{isHost ? 'You still keep the record. Your controls are at the bottom.' : text}</p>
  </Note>
);

/** Name list for a night pick. Module scope, so a broadcast never remounts the rows mid-tap. */
const NamePick: React.FC<{ rows: NameRollRow[]; selectedId: string | null; onSelect: (id: string) => void; label: string }> = ({ rows, selectedId, onSelect, label }) => (
  <NameRoll rows={rows} columns={rows.length > 6 ? 2 : 1} onSelect={onSelect} selectedId={selectedId} showMark aria-label={label} />
);

/** One line of the resolution checklist. */
const Check: React.FC<{ ok: boolean | null; children: React.ReactNode }> = ({ ok, children }) => (
  <li className="flex items-start gap-3" style={{ padding: '10px 0', borderBottom: '1px solid var(--oc-rule)' }}>
    <span aria-hidden="true" className="oc-sans" style={{ width: 20, flex: 'none', textAlign: 'center', color: ok ? 'var(--oc-verdigris)' : 'var(--oc-ash)', fontWeight: 700 }}>
      {ok === null ? '?' : ok ? '✓' : '✗'}
    </span>
    <span className="oc-small" style={{ color: ok ? 'var(--oc-tallow)' : 'var(--oc-ash)', fontSize: 16 }}>{children}</span>
  </li>
);

/**
 * All night steps: initial witch (Black Cat), witch vote, constable, confession, resolution.
 * Renders nothing outside the night phases.
 *
 * Band contract (ui/README.md): the player's own action goes in the `screen` zone and is the same
 * button, with the same label pattern, on every living phone; host-only controls go in the `host`
 * zone (App's HostControls owns it in the sealed steps; this screen owns it at Confession and
 * Resolution, where HostControls mounts nothing).
 */
export const Night: React.FC<NightProps> = ({
  gameState, myPlayerId, myPlayer, myHand, isHost, sendAction, advancePhase, resolveNight,
  selectedPlayerId, setSelectedPlayerId, selectedCardId, setSelectedCardId, currentDisplayFact,
  confessionWaitingFor, confessionHostSecondary,
}) => {
  const isWitch = !!myPlayer?.hasRevealedWitch;
  const isConstable = myHand.some(c => c.type === CardType.CONSTABLE && !c.isRevealed); // Power disabled once revealed
  const isDead = !!myPlayer?.isDead;

  // Name I last sealed this step (sendAction clears the selection). Reset when the step changes.
  const [sealedId, setSealedId] = useState<string | null>(null);
  const [confirmConfess, setConfirmConfess] = useState(false);
  const [confirmDies, setConfirmDies] = useState(false);
  useEffect(() => { setSealedId(null); setConfirmConfess(false); setConfirmDies(false); }, [gameState.phase, gameState.turnCounter]);

  const nameOf = (id: string | null | undefined) => (id === 'SKIP' ? 'no one' : id ? gameState.players.find(p => p.id === id)?.name : undefined);
  const confirmed = (gameState.nightConfirmations || []).includes(myPlayerId);

  // The Black Cat is placed in secret on the first night: never draw it in the roll then, on any
  // phone (the coven's phones would otherwise grow a token beside the agreed name: a glance tell).
  // After that it sits face up on the table, so every phone shows it the same way.
  const showCat = gameState.phase !== GamePhase.NIGHT_INITIAL_WITCH;
  const rowsFor = (filter: (p: Player) => boolean): NameRollRow[] =>
    gameState.players.filter(filter).map(p => ({
      id: p.id,
      name: p.name,
      you: p.id === myPlayerId,
      tone: p.isDisconnected ? 'offline' : 'plain',
      status: p.isDisconnected ? 'offline' : p.isGhost ? 'ghost' : undefined,
      trailing: showCat && p.hasBlackCat ? <BlackCatToken size={30} label={`${p.name} holds the Black Cat`} /> : undefined,
    }));

  const strip = (secret: React.ReactNode, label: string) => (
    <Peek
      variant="strip"
      label={label}
      hint={<><Art.FlameArt width={14} height={22} style={{ opacity: 0.55 }} />Hold here to see where you stand</>}
      secret={<PeekStripFace>{secret}</PeekStripFace>}
      style={{ height: STRIP_HEIGHT }}
    />
  );

  /** One sealed note for every role in a step; only the second sentence depends on the step. */
  const sealedNote = (tail: string, tone: 'flame' | 'lantern') => (
    <Note tone={tone} role="status">
      Your choice is sealed{sealedId ? `: ${nameOf(sealedId)}` : ''}. {tail}
    </Note>
  );
  const sealedLabel = sealedId ? `Sealed: ${nameOf(sealedId)}` : 'Sealed';
  const sealedIcon = <WaxSeal size={26} stamp />;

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
      <StripLines
        lead={<>
          {allVotes.length === 0 && (otherWitches.length ? 'The coven has not chosen yet.' : 'You are the coven. Choose alone.')}
          {consensusReached && `The coven agrees: ${allVotes[0].targetName}.`}
          {!allVotesSame && allVotes.length > 1 && 'Your picks differ. Agree on one name.'}
          {allVotes.length > 0 && allVotesSame && !allWitchesVoted && `Waiting on ${aliveWitches.length - allVotes.length} more of the coven.`}
        </>}
        detail={<>
          You: {myVote ? myVote.targetName : 'not yet'}
          {otherWitches.map(w => {
            const v = allVotes.find(x => x.voterId === w.id);
            return <React.Fragment key={w.id}> · {w.name}: {v ? v.targetName : 'not yet'}</React.Fragment>;
          })}
        </>}
      />
    );
    const townSecret = <StripLines lead="You stand with the town." detail="Your pick has no effect." />;

    const seal = () => {
      if (!selectedPlayerId) return;
      setSealedId(selectedPlayerId);
      if (isWitch) sendAction(isCat ? 'BLACK_CAT' : 'KILL_VOTE', { targetId: selectedPlayerId });
      else sendAction('NIGHT_CONFIRM', { fakeTargetId: selectedPlayerId });
      setSelectedPlayerId(null);
    };

    // Same button on every phone: pick, seal, then "Sealed: X" (a new pick offers "Seal Y instead").
    const changing = confirmed && !!selectedPlayerId && selectedPlayerId !== sealedId;
    const label = !selectedPlayerId || (confirmed && !changing)
      ? (confirmed ? sealedLabel : 'Pick a name to seal')
      : changing ? `Seal ${nameOf(selectedPlayerId)} instead` : `Seal my choice: ${nameOf(selectedPlayerId)}`;
    const canSeal = !!selectedPlayerId && (!confirmed || changing);

    return (
      <Section>
        <Heading
          kicker={isCat ? 'The first night' : 'The witching hour'}
          title={isCat ? 'Where does the Black Cat sit?' : 'Choose a name.'}
          art={isCat ? <BlackCatToken size={44} label="The Black Cat" /> : <Art.CrescentArt width={30} height={30} />}
        />
        {isDead ? (
          <>
            <DeadSpectator isHost={isHost} text="The living make their choices in the dark." />
            <RecordFact>{currentDisplayFact}</RecordFact>
          </>
        ) : (
          <>
            <p className="oc-lede oc-night-lede">
              Every phone shows this same screen. Only the witches’ choice {isCat ? 'places the Black Cat' : 'is carried out'}, so choose as if yours were.
            </p>
            {strip(isWitch ? covenSecret : townSecret, 'Press and hold to see where you stand')}
            {/* Witches CAN target themselves (rulebook p.10); everyone sees the same names. */}
            <NamePick rows={rowsFor(p => !p.isDead)} selectedId={selectedPlayerId ?? sealedId} onSelect={setSelectedPlayerId} label="Choose a name" />
            {/* Under the list, so sealing never pushes the names down (the band already says "Sealed: X"). */}
            {confirmed && sealedNote('You can change it until the host moves on.', 'flame')}
            <RecordFact>{currentDisplayFact}</RecordFact>
            <StageActions zone="screen">
              <Button
                variant="night-outline"
                icon={confirmed && !changing ? sealedIcon : <Art.SealArt width={22} height={22} />}
                disabled={!canSeal}
                onClick={seal}
              >
                {label}
              </Button>
            </StageActions>
          </>
        )}
      </Section>
    );
  };

  /* ================= CONSTABLE ================= */
  const constableStep = () => {
    const guardId = gameState.constableGuardId;
    const guardChosen = !!guardId;
    // Everyone (Constable or not) is done once their seal is recorded: one rule for every phone.
    const done = confirmed;

    const constableSecret = !guardChosen ? (
      <StripLines
        lead="You hold the lantern tonight."
        detail={gameState.isSmallGameMode ? 'Small game: you may guard yourself, or no one.' : 'Guard one person. Not yourself.'}
      />
    ) : (
      <StripLines
        lead={guardId === 'SKIP' ? 'You chose to guard no one tonight.' : <>You guard {nameOf(guardId)} tonight.</>}
        detail="It holds until morning."
      />
    );
    const townSecret = <StripLines lead="You do not hold the lantern." detail="Your pick has no effect." />;

    const guard = () => {
      if (!selectedPlayerId) return;
      setSealedId(selectedPlayerId);
      if (isConstable) sendAction('GUARD_VOTE', { targetId: selectedPlayerId });
      else sendAction('NIGHT_CONFIRM', { fakeTargetId: selectedPlayerId });
      setSelectedPlayerId(null);
    };
    const guardNoOne = () => {
      setSealedId('SKIP');
      if (isConstable) sendAction('GUARD_SKIP', {});
      else sendAction('NIGHT_CONFIRM', {});
      setSelectedPlayerId(null);
    };

    // The list never depends on who holds the lantern. Small game (rulebook 2-3 players p.17): the
    // Constable may guard themselves, so every phone lists every living seat, its own included (a
    // non-Constable self-pick is a harmless decoy). Full game: every phone leaves out its own seat.
    const guardRows = rowsFor(p => !p.isDead && (gameState.isSmallGameMode || p.id !== myPlayerId));

    return (
      <Section>
        <Heading kicker="The watch" title="Who is guarded tonight?" art={<Art.LanternArt width={34} height={46} style={{ color: 'var(--oc-verdigris)' }} />} />
        {isDead ? (
          <>
            <DeadSpectator isHost={isHost} text="The Constable decides who to guard." />
            <RecordFact>{currentDisplayFact}</RecordFact>
          </>
        ) : (
          <>
            <p className="oc-lede oc-night-lede">
              Every phone shows this same screen. Only the Constable’s choice counts: that person cannot die tonight.
            </p>
            {strip(isConstable ? constableSecret : townSecret, 'Press and hold to see where you stand')}
            {done ? (
              sealedNote('It holds until morning.', 'lantern')
            ) : (
              <NamePick rows={guardRows} selectedId={selectedPlayerId} onSelect={setSelectedPlayerId} label="Choose who to guard" />
            )}
            <RecordFact>{currentDisplayFact}</RecordFact>
            <StageActions zone="screen">
              {done ? (
                <Button variant="night-outline" icon={sealedIcon} disabled>{sealedLabel}</Button>
              ) : gameState.isSmallGameMode ? (
                <BandRow>
                  <Button variant="quiet" onClick={guardNoOne}>Guard no one</Button>
                  <Button variant="night-outline" disabled={!selectedPlayerId} onClick={guard}>
                    {selectedPlayerId ? `Guard ${nameOf(selectedPlayerId)}` : 'Pick a name'}
                  </Button>
                </BandRow>
              ) : (
                <Button variant="night-outline" icon={<Art.LanternArt width={18} height={24} />} disabled={!selectedPlayerId} onClick={guard}>
                  {selectedPlayerId ? `Guard ${nameOf(selectedPlayerId)}` : 'Pick a name to guard'}
                </Button>
              )}
            </StageActions>
          </>
        )}
      </Section>
    );
  };

  /* ================= CONFESSION ================= */
  const confessionStep = () => {
    const guardId = gameState.constableGuardId;
    const hidden = myHand.filter(c => !c.isRevealed);
    const shown = myHand.filter(c => c.isRevealed);
    const pickedIndex = hidden.findIndex(c => c.id === selectedCardId);
    const picked = pickedIndex >= 0 ? hidden[pickedIndex] : undefined;
    const waiting = confessionWaitingFor ?? nightWaiting(gameState).length;
    const everyoneChose = waiting === 0;

    const confess = () => {
      setConfirmConfess(false);
      if (!picked) return;
      sendAction('SELF_REVEAL', { cardId: picked.id });
      setSelectedCardId(null);
    };

    return (
      <Section>
        <Heading kicker="Before dawn" title="Confess, or keep silent." art={<Art.CrescentArt width={30} height={30} />} />
        {isDead ? (
          <DeadSpectator isHost={isHost} text="The living decide whether to confess." />
        ) : (
          <p className="oc-lede">
            Turn one of your face-down cards up for the whole table and you cannot die tonight. A Witch card, or your last one, still counts against you.
          </p>
        )}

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

        {!isDead && (confirmed ? (
          <Note tone="flame" role="status">Your choice is sealed. Waiting for the hourglass.</Note>
        ) : (
          <>
            <p className="oc-label" style={{ margin: 0 }}>Your face-down cards. Hold one to read it, then pick it.</p>
            {/* Every hidden card picks the same way, whatever it is (R7.6): no card reacts differently. */}
            <div className="flex flex-wrap gap-3">
              {hidden.map((card, i) => {
                const on = selectedCardId === card.id;
                return (
                  <div key={card.id} className="flex flex-col items-center gap-2" style={{ width: 92 }}>
                    <Peek
                      variant="card"
                      label={`Press and hold to read card ${i + 1}`}
                      cover={<TryalBack />}
                      secret={<TryalFace type={card.type} />}
                      style={{ width: 92, aspectRatio: '166 / 226' }}
                    />
                    <span className="oc-small" style={{ color: on ? '#F6C866' : 'var(--oc-ash)', lineHeight: 1 }} aria-hidden="true">Card {i + 1}</span>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => setSelectedCardId(card.id)}
                      className="oc-sans w-full"
                      style={{
                        minHeight: 44, borderRadius: 'var(--oc-radius)', background: 'transparent', fontSize: 15,
                        color: on ? '#F6C866' : 'var(--oc-tallow)',
                        boxShadow: `inset 0 0 0 ${on ? 2 : 1.5}px ${on ? '#B9862F' : '#6E5A40'}`,
                      }}
                    >
                      {on ? 'Picked' : 'Pick'}
                    </button>
                  </div>
                );
              })}
              {shown.map(card => (
                <div key={card.id} className="flex flex-col items-center gap-2" style={{ width: 92 }}>
                  <TryalCard type={card.type} revealed size="sm" noFlip />
                  <span className="oc-small" style={{ lineHeight: 1 }}>Face up</span>
                </div>
              ))}
            </div>
          </>
        ))}

        {isHost
          ? <p className="oc-small" style={{ margin: 0 }}>Let the hourglass run out, then end the confession period below.</p>
          : <p className="oc-small" style={{ margin: 0 }}>The host ends the confession period when the hourglass runs out.</p>}

        {isHost && (
          <StageActions zone="host">
            {confessionHostSecondary && !everyoneChose ? (
              <BandRow>
                {confessionHostSecondary}
                <Button variant="primary" data-advance="" onClick={advancePhase} disabled>Waiting for everyone</Button>
              </BandRow>
            ) : (
              <Button variant="primary" data-advance="" onClick={advancePhase} disabled={!everyoneChose}>
                {everyoneChose ? 'End confession period' : 'Waiting for everyone to choose'}
              </Button>
            )}
          </StageActions>
        )}
        {!isDead && (confirmed ? (
          <StageStatus>Waiting for the hourglass.</StageStatus>
        ) : (
          <StageActions zone="screen">
            <BandRow>
              <Button variant="quiet" onClick={() => { setSelectedCardId(null); sendAction('CONFESSION_PASS', {}); }}>Keep silent</Button>
              <Button variant="night-outline" disabled={!picked} onClick={() => setConfirmConfess(true)}>
                {picked ? `Confess card ${pickedIndex + 1}` : 'Pick a card'}
              </Button>
            </BandRow>
          </StageActions>
        ))}

        <Sheet
          open={confirmConfess && !!picked && !confirmed}
          kicker="Before dawn"
          title={`Confess card ${pickedIndex + 1}?`}
          onDismiss={() => setConfirmConfess(false)}
          actions={(
            <>
              <Button variant="night-outline" onClick={confess}>Turn card {pickedIndex + 1} face up</Button>
              <Button variant="quiet" onClick={() => setConfirmConfess(false)}>Not yet</Button>
            </>
          )}
        >
          <p>Card {pickedIndex + 1} turns face up for the whole table, and you cannot die tonight.</p>
          <p className="oc-small" style={{ color: 'var(--oc-ash)' }}>The card still counts: a Witch card, or your last face-down card, can end your game.</p>
        </Sheet>
      </Section>
    );
  };

  /* ================= RESOLUTION ================= */
  const resolutionStep = () => {
    const target = gameState.nightKillTargetId ? gameState.players.find(p => p.id === gameState.nightKillTargetId) : undefined;
    // A target who confessed their last card (or a Witch card) is already dead: nothing to decide.
    const diedConfessing = !!target?.isDead;
    const isProtectedByConstable = !!target && gameState.nightKillTargetId === gameState.constableGuardId;
    const hasConfessed = !!target?.immune;
    const saved = isProtectedByConstable || hasConfessed;
    const decide = !!target && !diedConfessing && !saved;

    const continueBtn = <Button variant="primary" data-advance="" onClick={() => resolveNight(false)}>Continue to day</Button>;

    return (
      <Section>
        <Heading
          kicker="The night is over"
          title={target ? `The witches came for ${target.name}.` : 'The witches chose no one.'}
          art={target ? <WaxSeal size={40} label="On the record" /> : <Art.CrescentArt width={30} height={30} />}
        />
        {target ? (
          diedConfessing ? (
            <Note tone="wax">
              <span className="oc-fell" style={{ fontSize: 18 }}>{target.name} confessed tonight,</span>
              <span className="block">and the card they turned over put them out of the game.</span>
            </Note>
          ) : (
            <ul className="m-0 p-0 list-none">
              <Check ok={isProtectedByConstable}>{isProtectedByConstable ? 'Guarded by the Constable (Gavel token)' : 'Not guarded by the Constable'}</Check>
              <Check ok={hasConfessed}>{hasConfessed ? 'Confessed tonight (turned a card face up)' : 'Did not confess'}</Check>
              <Check ok={null}>Asylum card: check the table</Check>
              <Check ok={null}>Town Hall abilities: check the table</Check>
            </ul>
          )
        ) : (
          <p className="oc-lede">No one was targeted tonight.</p>
        )}

        {isHost && target && saved && !diedConfessing && (
          <Note tone="lantern"><span className="oc-fell" style={{ fontSize: 18 }}>{target.name} is protected and lives.</span></Note>
        )}
        {isHost && decide && (
          <p className="oc-small" style={{ margin: 0 }}>
            Check the table for an Asylum card or Town Hall ability. Then record below whether <b style={{ color: 'var(--oc-tallow)' }}>{target!.name}</b> lives or dies.
          </p>
        )}

        {isHost && (
          <StageActions zone="host">
            {decide ? (
              <>
                <Button variant="quiet" onClick={() => resolveNight(false)}>{target!.name} lives</Button>
                <Button variant="danger" onClick={() => setConfirmDies(true)}>{target!.name} dies</Button>
              </>
            ) : continueBtn}
          </StageActions>
        )}

        {isHost && decide && (
          <Sheet
            open={confirmDies}
            kicker="Record the night"
            title={`${target!.name} dies?`}
            onDismiss={() => setConfirmDies(false)}
            actions={(
              <>
                <Button variant="danger" onClick={() => { setConfirmDies(false); resolveNight(true); }}>
                  {gameState.isSmallGameMode ? `Frame ${target!.name}` : `Eliminate ${target!.name}`}
                </Button>
                <Button variant="quiet" onClick={() => setConfirmDies(false)}>Go back</Button>
              </>
            )}
          >
            <p>
              {gameState.isSmallGameMode
                ? `Up to two of ${target!.name}’s face-down cards are turned over, chosen by the player on their left.`
                : `${target!.name} is out of the game and all their cards are turned face up.`}
            </p>
            <p className="oc-small" style={{ color: 'var(--oc-ash)' }}>This cannot be undone.</p>
          </Sheet>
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

/* ================= 2-3 player night damage sheet ================= */

interface NightDamageOverlayProps {
  gameState: ScreenProps['gameState'];
  myPlayerId: string;
  sendAction: ScreenProps['sendAction'];
}

/**
 * 2-3 player mode: the left neighbour picks 2 of the target's cards to turn face up. A
 * non-dismissable Sheet over every phone (who chooses is public). If the chooser is offline or
 * gone, the host chooses for them (the engine accepts the host), so the night can never stall.
 */
export const NightDamageOverlay: React.FC<NightDamageOverlayProps> = ({ gameState, myPlayerId, sendAction }) => {
  const [picked, setPicked] = useState<string[]>([]);
  const sel = gameState.nightDamageSelection;
  const pending = !!sel?.pendingReveal;
  useEffect(() => { if (!pending) setPicked([]); }, [pending]);
  if (!sel || !pending) return null;

  const targetPlayer = gameState.players.find(p => p.id === sel.targetId);
  const chooser = gameState.players.find(p => p.id === sel.chooserId);
  const me = gameState.players.find(p => p.id === myPlayerId);
  const isChooser = myPlayerId === sel.chooserId;
  const chooserAway = !chooser || chooser.isDisconnected || chooser.isDead;
  const hostStandsIn = !isChooser && !!me?.isHost && chooserAway;
  const canChoose = isChooser || hostStandsIn;
  const targetHiddenCards = targetPlayer?.cards.filter(c => !c.isRevealed) || [];
  const need = Math.min(2, targetHiddenCards.length);
  const targetName = targetPlayer?.name ?? 'the target';

  const toggle = (id: string) => {
    if (picked.includes(id)) setPicked(picked.filter(x => x !== id));
    else if (picked.length < 2) setPicked([...picked, id]);
  };
  const submit = () => {
    if (picked.length === 0) return;
    sendAction('NIGHT_DAMAGE_SELECT', { cardIds: picked });
    setPicked([]);
  };

  return (
    <Sheet
      open
      kicker="In the night"
      title={`The witches came for ${targetName}.`}
      aria-label={`Night attack: the witches came for ${targetName}`}
      actions={canChoose && targetHiddenCards.length > 0 ? (
        <Button variant="danger" disabled={picked.length < need} onClick={submit}>Turn these cards face up</Button>
      ) : undefined}
    >
      {canChoose ? (
        <>
          <p className="oc-lede" style={{ margin: 0 }}>
            {hostStandsIn
              ? <>{chooser?.name ?? 'The player on their left'} is away, so you choose for them. </>
              : <>You sit to {targetName}’s left. </>}
            Choose <b style={{ color: 'var(--oc-tallow)' }}>{need === 1 ? '1 card' : '2 cards'}</b> of theirs to turn face up.
          </p>
          {targetHiddenCards.length === 0 ? (
            <p className="oc-small">No face-down cards remain.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-3 justify-center" style={{ padding: '4px 0' }}>
                {targetHiddenCards.map((card, idx) => {
                  const on = picked.includes(card.id);
                  return (
                    <button
                      key={card.id}
                      type="button"
                      aria-pressed={on}
                      aria-label={`Face-down card ${idx + 1}`}
                      onClick={() => toggle(card.id)}
                      style={{ position: 'relative', overflow: 'hidden', width: 72, aspectRatio: '166 / 226', borderRadius: 6, padding: 0, background: 'transparent', outline: on ? '2.5px solid #B9862F' : 'none', outlineOffset: 3 }}
                    >
                      <TryalBack />
                    </button>
                  );
                })}
              </div>
              <p className="oc-small text-center" style={{ margin: 0 }} role="status">
                Chosen: {picked.length} of {need}
              </p>
            </>
          )}
        </>
      ) : (
        <p className="oc-lede" style={{ margin: 0 }}>
          {chooser?.name ?? 'The player on their left'} is choosing which of {targetName}’s cards to turn face up.
          {chooserAway && ' They are away; the host can choose for them.'}
        </p>
      )}
    </Sheet>
  );
};

export default Night;
