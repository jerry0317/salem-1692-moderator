import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { GamePhase, CardType, Card, Player } from '../types';
import { peekGhostCard } from '../logic/session';
import {
  AccusationSlip, BlackCatToken, Button, NameRoll, Peek, PipLegend, RolePips, TryalBack, TryalCard, TryalFace, WaxSeal, tryalName,
} from '../ui';
import type { NameRollRow, PipRole } from '../ui';
import type { ScreenProps } from './common';

export interface GhostPeek { ghostId: string; card: Card }

export interface DayProps extends Pick<ScreenProps,
  'gameState' | 'myPlayerId' | 'myPlayer' | 'isHost' | 'isDarkMode' | 'sendAction'> {
  /** Result of a ghost peek (host computes locally; clients get it privately from the host). */
  ghostPeekModal: GhostPeek | null;
  setGhostPeekModal: (v: GhostPeek | null) => void;
}

/** Tap targets must be at least 44px; the ui small button is 40px. */
const TAP: React.CSSProperties = { minHeight: 44 };

/** Local overlay for confirm / result sheets (ui/ has no modal primitive). */
const Sheet: React.FC<{ label: string; onDismiss?: () => void; children: React.ReactNode }> = ({ label, onDismiss, children }) => createPortal(
  <div
    role="dialog"
    aria-modal="true"
    aria-label={label}
    onClick={(e) => { if (e.target === e.currentTarget && onDismiss) onDismiss(); }}
    style={{
      position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
      background: 'rgba(4,3,2,.82)', padding: '16px 16px max(16px, env(safe-area-inset-bottom))',
    }}
  >
    <div
      style={{
        width: '100%', maxWidth: 420, maxHeight: '100%', overflowY: 'auto', background: 'var(--oc-soot)',
        border: '1px solid var(--oc-oak-line)', borderRadius: 6, padding: '20px 16px 16px', color: 'var(--oc-tallow)',
        display: 'flex', flexDirection: 'column', gap: 14,
      }}
    >
      {children}
    </div>
  </div>,
  document.body
);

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

/** Day: pending accusation, the town roll (accuse, ghost peek), host docket (conspiracy). */
export const Day: React.FC<DayProps> = ({
  gameState, myPlayerId, myPlayer, isHost, sendAction, ghostPeekModal, setGhostPeekModal,
}) => {
  const [conspiracyModal, setConspiracyModal] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const pa = gameState.pendingAccusation;

  // Drop a tapped-but-unsent pick once an accusation is under way.
  useEffect(() => { if (pa) setPicked(null); }, [pa]);

  if (gameState.phase !== GamePhase.DAY) return null;

  const players = gameState.players;
  const living = players.filter(p => !p.isDead).length;
  const dead = players.length - living;
  const twoCol = players.length >= 8;

  const canAccuse = (p: Player) => !myPlayer?.isDead && !p.isDead && p.id !== myPlayerId && !pa;
  const canPeek = (p: Player) => !!p.isGhost && !p.isDead && p.cards.some(c => !c.isRevealed) && !myPlayer?.isDead;

  const accuse = (id: string) => sendAction('ACCUSE_START', { targetId: id });
  const peek = (p: Player) => {
    // Host knows the real card; clients ask the host, which answers privately.
    if (isHost) {
      const card = peekGhostCard(gameState, myPlayerId, p.id);
      if (card) setGhostPeekModal({ ghostId: p.id, card });
    } else {
      sendAction('PEEK_GHOST', { ghostId: p.id });
    }
  };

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
    const cat = p.hasBlackCat ? <BlackCatToken size={28} label="Holds the Black Cat" /> : null;
    const accuseBtn = !twoCol && canAccuse(p) ? (
      <Button small variant="quiet" style={TAP} onClick={() => accuse(p.id)} aria-label={`Accuse ${p.name}`}>Accuse</Button>
    ) : null;
    return {
      id: p.id,
      name: p.name,
      // Two columns are narrow: pips drop under the name so the name keeps its width.
      status: twoCol
        ? <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>{status && <span>{status}</span>}{pipsFor(p)}</span>
        : status,
      tone,
      dead: p.isDead,
      you: p.id === myPlayerId,
      pips: twoCol ? undefined : pipsFor(p),
      trailing: cat || accuseBtn ? <>{cat}{accuseBtn}</> : undefined,
      disabled: twoCol ? !canAccuse(p) : undefined,
    };
  });

  const pickedPlayer = picked ? players.find(p => p.id === picked) : undefined;
  const ghosts = players.filter(canPeek);
  const target = pa ? players.find(p => p.id === pa.targetId) : undefined;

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
          <Button variant="primary" style={TAP} onClick={() => sendAction('ACCUSE_ACCEPT', {})}>Accept accusation</Button>
          <Button variant="quiet" style={TAP} onClick={() => sendAction('ACCUSE_CANCEL', {})}>Refuse accusation</Button>
        </div>
      );
    } else if (iAmAccuser && pa.accepted) {
      slipNote = `${pa.targetName} accepted. Tap one of their face-down cards to turn it over for the court.`;
      slipBody = (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {target?.cards.map((c, i) => (
              <button
                key={c.id}
                type="button"
                disabled={c.isRevealed}
                onClick={() => { if (!c.isRevealed) sendAction('ACCUSE_REVEAL', { cardId: c.id }); }}
                aria-label={c.isRevealed ? `Card ${i + 1}, already shown: ${tryalName(c.type)}` : `Turn card ${i + 1}`}
                style={{
                  background: 'none', border: 0, padding: 0, minWidth: 44, minHeight: 44, cursor: c.isRevealed ? 'default' : 'pointer',
                  opacity: c.isRevealed ? 0.55 : 1, borderRadius: 4,
                }}
              >
                <TryalCard type={c.isRevealed ? c.type : CardType.NOT_A_WITCH} revealed={c.isRevealed} size="sm" noFlip />
              </button>
            ))}
          </div>
          <Button variant="quiet" style={TAP} onClick={() => sendAction('ACCUSE_CANCEL', {})}>Cancel accusation</Button>
        </div>
      );
    } else if (iAmAccuser) {
      slipNote = `Waiting for ${pa.targetName} to accept. Then you pick one of their cards to turn.`;
      slipBody = <Button variant="quiet" style={TAP} onClick={() => sendAction('ACCUSE_CANCEL', {})}>Withdraw accusation</Button>;
    } else {
      slipNote = pa.accepted
        ? `${pa.targetName} accepted. Waiting for ${pa.accuserName} to pick a card to turn.`
        : `Waiting for ${pa.targetName} to accept. Then ${pa.accuserName} picks one of their cards to turn.`;
    }
  }

  const peekGhostName = ghostPeekModal ? players.find(p => p.id === ghostPeekModal.ghostId)?.name ?? 'the ghost' : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <style>{'.day-roll{grid-template-columns:minmax(0,1fr)}.day-roll.oc-roll--2{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}'}</style>
      <h1 className="oc-h1">Court in session</h1>

      {pa ? (
        <AccusationSlip accuser={pa.accuserName} accused={pa.targetName} note={slipNote} sealed={pa.accepted}>
          {slipBody}
        </AccusationSlip>
      ) : (
        <p className="oc-lede">
          {myPlayer?.isDead
            ? 'You are dead. Watch the court; you cannot accuse.'
            : twoCol
              ? 'Speak your suspicions aloud. To accuse, tap a name, then Accuse.'
              : 'Speak your suspicions aloud. Tap Accuse beside a name to bring them before the court.'}
        </p>
      )}

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
          <span className="oc-label">The town</span>
          <span className="oc-small">{living} living{dead > 0 ? `, ${dead} dead` : ''}</span>
        </div>
        <div style={{ margin: '4px 0 2px' }}><PipLegend /></div>
        <NameRoll
          rows={rows}
          columns={twoCol ? 2 : 1}
          onSelect={twoCol ? (id) => setPicked(cur => (cur === id ? null : id)) : undefined}
          selectedId={twoCol ? picked : null}
          aria-label="The town"
          className="day-roll"
        />
      </div>

      {twoCol && pickedPlayer && canAccuse(pickedPlayer) && (
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="primary" style={{ ...TAP, flex: 1 }} onClick={() => accuse(pickedPlayer.id)}>Accuse {pickedPlayer.name}</Button>
          <Button variant="quiet" style={TAP} onClick={() => setPicked(null)}>Clear</Button>
        </div>
      )}

      {ghosts.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="oc-label">The ghosts</span>
          <p className="oc-small" style={{ margin: 0 }}>Look at one hidden card of a ghost, privately. Its hidden cards are shuffled after.</p>
          {ghosts.map(g => (
            <Button key={g.id} variant="quiet" style={TAP} onClick={() => peek(g)}>Peek at {g.name}'s card</Button>
          ))}
        </div>
      )}

      {isHost && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 4, borderTop: '1px solid var(--oc-rule)' }}>
          <span className="oc-label">Host</span>
          <Button variant="quiet" style={TAP} onClick={() => setConspiracyModal(true)}>Start conspiracy</Button>
        </div>
      )}

      {/* Conspiracy confirmation */}
      {conspiracyModal && (
        <Sheet label="Start conspiracy" onDismiss={() => setConspiracyModal(false)}>
          <h2 className="oc-h2">Start the conspiracy?</h2>
          <p className="oc-lede" style={{ margin: 0 }}>Each living player takes one hidden card from the player on their left.</p>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: 12, border: '1px solid var(--oc-oak-line)', borderRadius: 4 }}>
            <BlackCatToken size={40} label="Black Cat" />
            <p className="oc-small" style={{ margin: 0 }}>
              <strong style={{ color: 'var(--oc-tallow)' }}>Black Cat first.</strong> Whoever holds the Black Cat must reveal one of their cards before any cards are passed.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button
              variant="primary"
              style={{ ...TAP, flex: 1 }}
              onClick={() => { sendAction('TRIGGER_CONSPIRACY', {}); setConspiracyModal(false); }}
            >
              Start conspiracy
            </Button>
            <Button variant="quiet" style={TAP} onClick={() => setConspiracyModal(false)}>Cancel</Button>
          </div>
        </Sheet>
      )}

      {/* Ghost peek result (small game). Hold-to-read so the table can't see it. */}
      {ghostPeekModal && (
        <Sheet label="Ghost card">
          <h2 className="oc-h2">{peekGhostName}'s card</h2>
          <p className="oc-small" style={{ margin: 0 }}>Press and hold the card to read it. Keep it to yourself.</p>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <Peek
              secret={<TryalFace type={ghostPeekModal.card.type} />}
              cover={<TryalBack />}
              hint="Hold to read"
              style={{ width: 166, aspectRatio: '166 / 226' }}
            />
          </div>
          <Button
            variant="primary"
            icon={<WaxSeal size={26} />}
            style={TAP}
            onClick={() => {
              sendAction('SHUFFLE_GHOST', { ghostId: ghostPeekModal.ghostId });
              setGhostPeekModal(null);
            }}
          >
            Done, shuffle the ghost's cards
          </Button>
        </Sheet>
      )}
    </div>
  );
};

export default Day;
