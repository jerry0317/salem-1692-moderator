import React, { useEffect, useRef, useState } from 'react';
import { GamePhase, CardType, Card, Player } from '../types';
import {
  AccusationSlip, BlackCatToken, Button, NameRoll, Peek, PipLegend, RolePips, Sheet, StageActions, StageStatus,
  TryalBack, TryalCard, TryalFace, WaxSeal, tryalName,
} from '../ui';
import type { NameRollRow, PipRole } from '../ui';
import type { ScreenProps } from './common';

export interface GhostPeek { ghostId: string; card: Card }

export interface DayProps extends Pick<ScreenProps,
  'gameState' | 'myPlayerId' | 'myPlayer' | 'isHost' | 'isDarkMode' | 'sendAction' | 'advancePhase'> {
  /** Result of a ghost peek, from the host's authoritative state (never computed from this view). */
  ghostPeekModal: GhostPeek | null;
  setGhostPeekModal: (v: GhostPeek | null) => void;
  /**
   * Ask to look at one hidden card of a ghost (R12.2). App owns it: the host answers from its real
   * state, a client asks the host. Day only ever sees the redacted view, where ghost cards are blank.
   */
  peekGhost: (ghostId: string) => void;
}

/*
 * Day-only styles. The band and the sheets render outside this subtree (portals), but a <style>
 * element is global, so the `day-` classes reach them too.
 */
const CSS = `
/* names wrap, never ellipsize: a name is how the table tells two rows apart */
.day-roll .oc-roll__name{white-space:normal;overflow:visible;text-overflow:clip;overflow-wrap:anywhere}
/* rows nobody can accuse (you, the dead, while an accusation is open) stay at full strength */
.day-roll .oc-roll__row:disabled{opacity:1}
.day-under{display:none}
.day-under .oc-pips{margin-top:4px}
@media (max-width:374px){
  .day-roll:not(.oc-roll--2) .day-trail{display:none}
  .day-roll:not(.oc-roll--2) .day-under{display:flex}
  .day-legend .oc-legend{gap:4px 10px;font-size:13.5px}
}
.day-legend .oc-legend{gap:4px 12px}
.day-town{display:flex;justify-content:space-between;align-items:baseline;gap:8px}
.day-ghosts{display:flex;flex-direction:column;gap:8px}
/* accuser's picker: one row of five on a phone, more wrap */
.day-pick{display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:8px;align-items:start}
.day-pick__card{appearance:none;background:none;border:0;margin:0;padding:0;border-radius:5px;cursor:pointer;
  -webkit-tap-highlight-color:transparent;touch-action:manipulation;display:block;width:100%}
.day-pick__card:focus-visible{outline:2px solid var(--oc-ink);outline-offset:2px}
.day-pick__card:active .oc-card{transform:translateY(1px)}
.day-pick__card .oc-card,.day-pick__turned .oc-card{--w:100%}
/* already turned: a real card on the record, not a faded slot */
.day-pick__turned{position:relative;border-radius:5px}
.day-pick__turned .oc-card__side{box-shadow:0 0 0 1.5px var(--oc-ink)}
.day-pick__turned .oc-face__name{font-size:16cqw}
.day-pick__seal{position:absolute;right:-6px;top:-6px;z-index:2}
/* host row: Conspiracy takes what it needs, Start the night the rest (primary on the thumb side) */
.day-hostrow,.day-accuserow{display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px}
.day-hostrow .oc-btn,.day-accuserow .oc-btn{font-size:16px;padding:0 12px;min-height:56px}
.day-accuserow .oc-btn--primary{overflow-wrap:anywhere}
/* sheet: the cat note is a ruled row, not a box in a box */
.day-catnote{display:flex;gap:12px;align-items:flex-start;padding-top:12px;border-top:1px solid var(--oc-rule)}
.day-catnote p{font-size:var(--oc-fs-small);line-height:1.45;color:var(--oc-ash)}
.day-catnote strong{color:var(--oc-tallow);font-weight:600}
.day-peekcard{display:flex;justify-content:center;padding:4px 0}
`;

/** Pip row for a player: shown cards first, then the hidden ones. */
const pipsFor = (p: Player) => {
  const revealed = p.cards.filter(c => c.isRevealed);
  const hidden = p.cards.filter(c => !c.isRevealed);
  const roles: PipRole[] = [...revealed.map(c => c.type as PipRole), ...hidden.map(() => 'HIDDEN' as PipRole)];
  if (roles.length === 0) return undefined;
  return (
    <RolePips
      roles={roles}
      size={20}
      separateAfter={revealed.length > 0 && hidden.length > 0 ? revealed.length : undefined}
      label={`${revealed.length} of ${p.cards.length} cards shown`}
    />
  );
};

/** Day: pending accusation, the town roll (tap a name, then Accuse), ghost peeks, host docket. */
export const Day: React.FC<DayProps> = ({
  gameState, myPlayerId, myPlayer, isHost, sendAction, advancePhase, ghostPeekModal, setGhostPeekModal, peekGhost,
}) => {
  const [conspiracyOpen, setConspiracyOpen] = useState(false);
  const [nightOpen, setNightOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const pa = gameState.pendingAccusation;

  // Drop a tapped-but-unsent pick once an accusation is under way.
  useEffect(() => { if (pa) setPicked(null); }, [pa]);
  // The "drop the accusation?" question is moot once the accusation is settled.
  useEffect(() => { if (!pa) setNightOpen(false); }, [pa]);
  // A peek belongs to this Day. If the night starts while the card is still open, close it, so it
  // never reappears next Day with a stale card.
  const closePeek = useRef(setGhostPeekModal);
  closePeek.current = setGhostPeekModal;
  useEffect(() => () => closePeek.current(null), []);

  if (gameState.phase !== GamePhase.DAY) return null;

  const players = gameState.players;
  const living = players.filter(p => !p.isDead).length;
  const dead = players.length - living;
  const twoCol = players.length >= 8;
  const iAmDead = !!myPlayer?.isDead;

  const canAccuse = (p: Player) => !iAmDead && !p.isDead && p.id !== myPlayerId && !pa;
  const canPeek = (p: Player) => !!p.isGhost && !p.isDead && p.cards.some(c => !c.isRevealed) && !iAmDead;

  const accuse = (id: string) => { setPicked(null); sendAction('ACCUSE_START', { targetId: id }); };

  const statusFor = (p: Player): { status?: string; tone: NameRollRow['tone'] } => {
    if (p.isDead) return { status: p.isGhost ? 'ghost, gone' : 'dead', tone: 'plain' };
    if (pa?.accuserId === p.id) return { status: 'accusing', tone: 'accusing' };
    if (pa?.targetId === p.id) return { status: pa.accepted ? 'accused, a card to turn' : 'accused, waiting', tone: 'accused' };
    if (p.isDisconnected) return { status: 'offline', tone: 'offline' };
    if (p.isGhost) return { status: 'ghost', tone: 'plain' };
    return { tone: 'plain' };
  };

  const rows: NameRollRow[] = players.map(p => {
    const { status, tone } = statusFor(p);
    const pips = pipsFor(p);
    const cat = p.hasBlackCat ? <BlackCatToken size={28} label="Holds the Black Cat" /> : null;
    // Two columns are narrow, so pips always sit under the name there. In one column they sit on
    // the right, and drop under the name on very narrow phones (CSS swaps .day-trail / .day-under).
    const under = twoCol ? pips : pips && <span className="day-under">{pips}</span>;
    const statusNode = status || under
      ? <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>{status && <span>{status}</span>}{under}</span>
      : undefined;
    return {
      id: p.id,
      name: p.name,
      status: statusNode,
      tone,
      dead: p.isDead,
      you: p.id === myPlayerId,
      pips: !twoCol && pips ? <span className="day-trail">{pips}</span> : undefined,
      trailing: cat ?? undefined,
      disabled: !canAccuse(p),
    };
  });

  const pickedPlayer = picked ? players.find(p => p.id === picked) : undefined;
  const pickLive = pickedPlayer && canAccuse(pickedPlayer) ? pickedPlayer : undefined;
  const ghosts = players.filter(canPeek);
  const target = pa ? players.find(p => p.id === pa.targetId) : undefined;
  const catHolder = players.find(p => p.hasBlackCat && !p.isDead);

  // ---- accusation slip copy + controls, per viewer ----
  let slipNote: string | undefined;
  let slipBody: React.ReactNode = null;
  if (pa) {
    const iAmTarget = pa.targetId === myPlayerId;
    const iAmAccuser = pa.accuserId === myPlayerId;
    if (iAmTarget && !pa.accepted) {
      slipNote = `You are accused. Accept, and ${pa.accuserName} turns one of your face-down cards. Refuse, and the accusation is dropped.`;
      slipBody = (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <Button variant="primary" onClick={() => sendAction('ACCUSE_ACCEPT', {})}>Accept accusation</Button>
          <Button variant="quiet" onClick={() => sendAction('ACCUSE_CANCEL', {})}>Refuse accusation</Button>
        </div>
      );
    } else if (iAmAccuser && pa.accepted) {
      slipNote = `${pa.targetName} accepted. Tap one of their face-down cards to turn it over for the court.`;
      slipBody = (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="day-pick">
            {target?.cards.map((c, i) => c.isRevealed ? (
              <div key={c.id} className="day-pick__turned" role="img" aria-label={`Card ${i + 1}, already shown: ${tryalName(c.type)}`}>
                <TryalCard type={c.type} revealed size="xs" noFlip />
                <WaxSeal className="day-pick__seal" size={22} />
              </div>
            ) : (
              <button
                key={c.id}
                type="button"
                className="day-pick__card"
                onClick={() => sendAction('ACCUSE_REVEAL', { cardId: c.id })}
                aria-label={`Turn card ${i + 1}`}
              >
                <TryalCard type={CardType.NOT_A_WITCH} revealed={false} size="xs" noFlip />
              </button>
            ))}
          </div>
          <Button variant="quiet" onClick={() => sendAction('ACCUSE_CANCEL', {})}>Cancel accusation</Button>
        </div>
      );
    } else if (iAmAccuser) {
      slipNote = `Waiting for ${pa.targetName} to accept. Then you pick one of their cards to turn.`;
      slipBody = <Button variant="quiet" onClick={() => sendAction('ACCUSE_CANCEL', {})}>Withdraw accusation</Button>;
    } else {
      slipNote = pa.accepted
        ? `${pa.targetName} accepted. Waiting for ${pa.accuserName} to pick a card to turn.`
        : `Waiting for ${pa.targetName} to accept. Then ${pa.accuserName} picks one of their cards to turn.`;
    }
  }

  const peekGhostName = ghostPeekModal ? players.find(p => p.id === ghostPeekModal.ghostId)?.name ?? 'The ghost' : '';
  const catIsMine = catHolder?.id === myPlayerId;

  // Starting the night ends the Day; an open accusation would vanish with it, so ask first.
  const startNight = () => { if (pa) setNightOpen(true); else advancePhase(); };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <style>{CSS}</style>
      <h1 className="oc-h1">Court in session</h1>

      {pa ? (
        <AccusationSlip accuser={pa.accuserName} accused={pa.targetName} note={slipNote} sealed={pa.accepted}>
          {slipBody}
        </AccusationSlip>
      ) : (
        <p className="oc-lede">
          {iAmDead
            ? 'You are dead. Watch the court; you cannot accuse.'
            : 'Speak your suspicions aloud. To accuse someone, tap their name, then Accuse.'}
        </p>
      )}

      <div>
        <div className="day-town">
          <span className="oc-label">The town</span>
          <span className="oc-small">{living} living{dead > 0 ? `, ${dead} dead` : ''}</span>
        </div>
        <div className="day-legend" style={{ margin: '4px 0 6px' }}><PipLegend /></div>
        <NameRoll
          rows={rows}
          columns={twoCol ? 2 : 1}
          onSelect={(id) => {
            const p = players.find(x => x.id === id);
            if (p && canAccuse(p)) setPicked(cur => (cur === id ? null : id));
          }}
          selectedId={pickLive ? pickLive.id : null}
          aria-label="The town"
          className="day-roll"
        />
      </div>

      {ghosts.length > 0 && (
        <div className="day-ghosts">
          <span className="oc-label">The ghosts</span>
          <p className="oc-small" style={{ margin: 0 }}>Look at one hidden card of a ghost, privately. Its hidden cards are shuffled after.</p>
          {ghosts.map(g => (
            <Button key={g.id} variant="quiet" onClick={() => peekGhost(g.id)}>Peek at {g.name}’s card</Button>
          ))}
        </div>
      )}

      {/* ---- band ---- */}
      {isHost && (
        <StageActions zone="host">
          <div className="day-hostrow">
            <Button variant="quiet" aria-label="Start conspiracy" onClick={() => setConspiracyOpen(true)}>Conspiracy</Button>
            {/* Lit only when it is the natural next step: never a second flame beside Accept/Accuse. */}
            <Button variant={pa || pickLive ? 'quiet' : 'primary'} data-advance="" onClick={startNight}>Start the night</Button>
          </div>
        </StageActions>
      )}
      {pickLive ? (
        <StageActions zone="screen">
          <div className="day-accuserow">
            <Button variant="quiet" onClick={() => setPicked(null)}>Clear</Button>
            <Button variant="primary" onClick={() => accuse(pickLive.id)}>Accuse {pickLive.name}</Button>
          </div>
        </StageActions>
      ) : !isHost && !iAmDead && !pa ? (
        <StageStatus>Tap a name to accuse.</StageStatus>
      ) : null}

      {/* ---- sheets ---- */}
      <Sheet
        open={conspiracyOpen}
        title="Start the conspiracy?"
        onDismiss={() => setConspiracyOpen(false)}
        actions={(
          <>
            <Button variant="primary" onClick={() => { setConspiracyOpen(false); sendAction('TRIGGER_CONSPIRACY', {}); }}>Start conspiracy</Button>
            <Button variant="quiet" onClick={() => setConspiracyOpen(false)}>Cancel</Button>
          </>
        )}
      >
        <p>Each living player takes one face-down card from the player on their left.</p>
        {catHolder ? (
          <div className="day-catnote">
            <BlackCatToken size={36} label="The Black Cat" />
            <p>
              <strong>Black Cat first.</strong> The Black Cat sits with {catIsMine ? 'you' : catHolder.name}. Before
              any card passes, whoever drew Conspiracy turns one of {catIsMine ? 'your' : 'their'} face-down
              cards face up, and chooses which.
            </p>
          </div>
        ) : (
          <p className="oc-small">No one holds the Black Cat, so no card is turned first.</p>
        )}
        {pa && <p className="oc-small">The open accusation of {pa.targetName} is dropped.</p>}
      </Sheet>

      <Sheet
        open={nightOpen && !!pa}
        title="Start the night now?"
        onDismiss={() => setNightOpen(false)}
        actions={(
          <>
            <Button variant="primary" onClick={() => { setNightOpen(false); advancePhase(); }}>Drop it and start the night</Button>
            <Button variant="quiet" onClick={() => setNightOpen(false)}>Keep the court sitting</Button>
          </>
        )}
      >
        {pa && (
          <p>
            {pa.accuserName}’s accusation of {pa.targetName} is still open. If the night starts now, it is dropped and no card is turned.
          </p>
        )}
      </Sheet>

      {/* Ghost peek result (small game). Hold-to-read so the table can't see it. The host already
          reshuffled the ghost's hidden cards when it answered the look (logic/session peekGhost). */}
      <Sheet
        open={!!ghostPeekModal}
        kicker="Keep it to yourself"
        title={`${peekGhostName}’s card`}
        actions={ghostPeekModal && (
          <Button
            variant="primary"
            icon={<WaxSeal size={26} />}
            onClick={() => setGhostPeekModal(null)}
          >
            Done
          </Button>
        )}
      >
        {ghostPeekModal && (
          <>
            <p className="oc-small">Press and hold the card to read it.</p>
            <div className="day-peekcard">
              <Peek
                secret={<TryalFace type={ghostPeekModal.card.type} />}
                cover={<TryalBack />}
                hint="Hold to read"
                label={`${peekGhostName}’s card. Press and hold to read it.`}
                style={{ width: 166, aspectRatio: '166 / 226' }}
              />
            </div>
          </>
        )}
      </Sheet>
    </div>
  );
};

export default Day;
