import React, { useEffect, useId, useRef, useState } from 'react';
import { GameState, MIN_PLAYERS, MAX_PLAYERS } from '../types';
import { Button, NameRoll, RoomCode, Art, StageActions, StageStatus } from '../ui';
import type { NameRollRow } from '../ui';

/** Room codes are the host's 4-character PeerJS id. The filter keeps A-Z and 0-9 (a superset of every code alphabet in use). */
const CODE_LEN = 4;
const cleanCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN);

/** How long "Knocking…" waits for the host before the Join button comes back. */
const KNOCK_MS = 10000;

/*
 * Local styles for the lobby screens ("By One Candle"). All classes prefixed oc-lb-.
 * Layout contract (ui/README.md): nothing here is sticky or fixed; bottom actions go through
 * <StageActions>, so they live in the stage band, outside the scroller.
 */
const LOBBY_CSS = `
.oc-lb { max-width: 430px; margin: 0 auto; width: 100%; display: flex; flex-direction: column; }
.oc-lb-center { text-align: center; }
.oc-lb-house { display: block; margin: 4px auto 0; width: 140px; height: 78px; color: #6E5A40; }
.oc-lb-title { font-family: var(--oc-fell); font-size: 64px; line-height: .9; margin-top: 6px; color: var(--oc-tallow); letter-spacing: -.01em; }
.oc-lb-year { font-family: var(--oc-fell); font-size: 34px; line-height: 1; margin-top: 2px; color: var(--oc-tallow); }
.oc-lb-imprint { font-family: var(--oc-fell); font-style: italic; font-size: 17px; color: var(--oc-ash); margin-top: 8px; }
.oc-lb-fleuron { display: flex; align-items: center; justify-content: center; gap: 10px; margin: 10px auto 0; color: #6b5a44; }
.oc-lb-fleuron i { display: block; width: 54px; height: 1px; background: currentColor; }
.oc-lb-fleuron b { width: 6px; height: 6px; transform: rotate(45deg); box-shadow: inset 0 0 0 1px currentColor; display: block; }
.oc-lb-lede { font-size: 16.5px; line-height: 1.45; color: var(--oc-ash); max-width: 34ch; margin: 10px auto 0; }
.oc-lb-dim { font-family: var(--oc-fell); font-style: italic; font-size: 17px; line-height: 1.35; color: var(--oc-ash); margin: 10px auto 0; max-width: 34ch; }
.oc-lb-form { margin-top: 18px; text-align: left; display: flex; flex-direction: column; }
.oc-lb-field { display: block; margin-bottom: 18px; }
.oc-lb-label { display: block; margin-bottom: 6px; font-family: var(--oc-fell); font-style: italic; font-size: 18px; color: var(--oc-ash); }
.oc-lb-line { width: 100%; box-sizing: border-box; background: transparent; border: 0; border-bottom: 1.5px solid var(--oc-oak-line);
  font-family: var(--oc-fell); font-size: 28px; color: var(--oc-tallow); padding: 4px 0 6px; min-height: 48px; outline: none; border-radius: 0; caret-color: var(--oc-flame);
  -webkit-appearance: none; appearance: none; }
.oc-lb-line:focus { border-bottom-color: var(--oc-flame); box-shadow: 0 1px 0 var(--oc-flame); }
/* the flame underline is the focus mark; no second box around the field */
.oc-stage .oc-lb-line:focus-visible { outline: none; }
.oc-lb-line::placeholder { color: #6E5A40; font-style: italic; }
.oc-lb-sorts { position: relative; display: flex; gap: 10px; }
.oc-lb-sort { width: 58px; height: 64px; display: grid; place-items: center; font-family: var(--oc-sans); font-weight: 500; font-size: 34px;
  font-variant-numeric: lining-nums; color: var(--oc-tallow); background: linear-gradient(180deg,#2E2218,#1C140D); border-radius: 4px;
  box-shadow: inset 0 1px 0 rgba(255,225,170,.10), inset 0 0 0 1px var(--oc-oak-line), 0 3px 0 #0a0705; }
.oc-lb-sort.is-next { box-shadow: inset 0 1px 0 rgba(255,225,170,.10), inset 0 0 0 1.5px var(--oc-flame), 0 3px 0 #0a0705; }
.oc-lb-sort.is-empty { color: #4E3E2C; }
.oc-lb-codeinput { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; border: 0; padding: 0; margin: 0;
  font-size: 16px; color: transparent; background: transparent; caret-color: transparent; letter-spacing: 40px; cursor: text; }
.oc-lb-hint { font-size: 15px; line-height: 1.35; color: var(--oc-ash); margin: 8px 0 0; min-height: 41px; }
.oc-lb-form .oc-btn { width: 100%; margin-top: 6px; }
/* Band row on the landing: the host path, beside its question. */
.oc-lb-host { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; column-gap: 12px; }
.oc-lb-host > span { font-family: var(--oc-fell); font-style: italic; font-size: 17px; line-height: 1.2; color: var(--oc-ash); }
.oc-band .oc-lb-host .oc-btn { width: 100%; }
/* Short phones (Safari with its bars): tighten the title page so the form fits whole, never with a few-px scroll range. */
@media (max-height: 760px) {
  .oc-lb-house { display: none; }
  .oc-lb-title { font-size: 50px; }
  .oc-lb-year { font-size: 26px; }
  .oc-lb-imprint { margin-top: 4px; }
  .oc-lb-fleuron { margin-top: 8px; }
  .oc-lb-lede, .oc-lb-landing .oc-lb-dim { margin-top: 6px; }
  .oc-lb-form { margin-top: 16px; }
}
@media (max-height: 700px) {
  .oc-lb-landing .oc-lb-lede { display: none; }
  .oc-lb-title { font-size: 46px; }
  .oc-lb-field { margin-bottom: 14px; }
}
@media (max-height: 660px) {
  .oc-lb-fleuron { display: none; }
  .oc-lb-title { font-size: 42px; }
  .oc-lb-form { margin-top: 12px; }
}
@media (max-height: 600px) {
  .oc-lb-landing .oc-lb-dim, .oc-lb-imprint { display: none; }
  .oc-lb-title { font-size: 40px; }
  .oc-lb-year { font-size: 24px; }
  .oc-lb-form { margin-top: 8px; }
  .oc-lb-field { margin-bottom: 10px; }
}
/* Keyboard up (ui/viewport.ts pins the stage above it): the title page steps aside so the name,
   the code, the hint and Join fit in the ~330px a small phone has left. */
:root[data-kb="open"] .oc-lb-landing :is(.oc-lb-house, .oc-lb-title, .oc-lb-year, .oc-lb-imprint, .oc-lb-fleuron, .oc-lb-lede, .oc-lb-dim) { display: none; }
:root[data-kb="open"] .oc-lb-landing .oc-lb-form { margin-top: 0; }
:root[data-kb="open"] .oc-lb-landing .oc-lb-field { margin-bottom: 12px; }
:root[data-kb="open"] .oc-lb-landing .oc-lb-label { margin-bottom: 4px; }
.oc-lb-h2 { font-family: var(--oc-fell); font-size: 28px; line-height: 1.1; font-weight: 400; color: var(--oc-tallow); margin: 0; }
.oc-lb-codewrap { display: flex; justify-content: center; margin: 14px 0 8px; }
.oc-lb-sec { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin: 22px 0 4px; border-bottom: 1px solid var(--oc-rule); padding-bottom: 6px; }
.oc-lb-sec h3 { font-family: var(--oc-fell); font-size: 22px; font-weight: 400; margin: 0; color: var(--oc-tallow); white-space: nowrap; }
.oc-lb-sec h3 small { font-family: var(--oc-sans); font-size: 18px; color: var(--oc-ash); font-variant-numeric: lining-nums; }
.oc-lb-sec span { font-size: 14.5px; color: var(--oc-ash); text-align: right; }
.oc-lb-arrows { display: flex; gap: 6px; }
.oc-lb-arrow { width: 44px; height: 44px; display: grid; place-items: center; border: 0; border-radius: 6px; background: transparent;
  color: var(--oc-tallow); box-shadow: inset 0 0 0 1.5px #6E5A40; font-size: 18px; cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.oc-lb-arrow:disabled { opacity: .3; cursor: not-allowed; }
.oc-lb-arrow:focus-visible { outline: 2px solid var(--oc-flame); outline-offset: 2px; }
.oc-lb-mode { margin-top: 18px; padding: 12px 14px; border-radius: 6px; box-shadow: inset 0 0 0 1px var(--oc-rule); background: rgba(36,26,17,.5); }
.oc-lb-mode.is-over { box-shadow: inset 0 0 0 1.5px #8A6A3C; }
.oc-lb-mode b { display: block; font-family: var(--oc-fell); font-weight: 400; font-size: 19px; color: var(--oc-tallow); }
.oc-lb-mode p { margin: 4px 0 0; font-size: 15px; line-height: 1.4; color: var(--oc-ash); }
.oc-lb-wait { font-size: 15px; color: var(--oc-ash); text-align: center; margin: 0; }
.oc-lb-pulse { animation: oc-lb-pulse 2.4s ease-in-out infinite; }
@keyframes oc-lb-pulse { 50% { opacity: .55; } }
@media (prefers-reduced-motion: reduce) { .oc-lb-pulse { animation: none; } }
.oc-lb-panel { padding-top: 40px; }
@media (min-height: 760px) { .oc-lb-panel { padding-top: 88px; } }
`;

const LobbyStyles: React.FC = () => <style>{LOBBY_CSS}</style>;

const Fleuron: React.FC = () => (
  <div className="oc-lb-fleuron" aria-hidden="true"><i /><b /><i /></div>
);

/** Meeting-house woodcut for the landing screen (own drawing, single stroke). */
const House: React.FC = () => (
  <svg className="oc-lb-house" viewBox="0 0 210 118" aria-hidden="true">
    <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round">
      <path d="M18 62 L105 16 L192 62" />
      <path d="M30 56 V112 H180 V56" />
      <path d="M96 112 V84 Q105 74 114 84 V112" />
      <path d="M98 20 V8 H112 V20 M96 8 L105 1 L114 8" />
      <rect x="44" y="70" width="22" height="26" /><rect x="144" y="70" width="22" height="26" />
      <path d="M44 83 H66 M55 70 V96 M144 83 H166 M155 70 V96" strokeWidth=".7" />
      <path d="M2 112 H208" />
    </g>
    <rect x="148" y="74" width="14" height="18" fill="#F4B544" opacity=".35" />
  </svg>
);

/** Rejoin in progress overlay. */
export const Reconnecting: React.FC<{ onCancel: () => void }> = ({ onCancel }) => (
  <div className="oc-lb oc-lb-center oc-lb-panel">
    <LobbyStyles />
    <Art.FlameArt width={40} height={64} aria-hidden="true" style={{ color: 'var(--oc-flame)', margin: '0 auto', display: 'block' }} />
    <h1 className="oc-lb-h2" style={{ marginTop: 14 }}>Finding your seat again</h1>
    <p className="oc-lb-lede oc-lb-pulse" role="status">Reconnecting to the game…</p>
    <p className="oc-lb-dim">Keep this page open. Your cards come back when the host’s phone answers.</p>
    <StageActions zone="screen">
      <Button variant="quiet" onClick={onCancel}>Cancel and start fresh</Button>
    </StageActions>
  </div>
);

/** Client lost the host. */
export const HostLost: React.FC<{ onRetry: () => void; onLeave: () => void }> = ({ onRetry, onLeave }) => (
  <div className="oc-lb oc-lb-center oc-lb-panel">
    <LobbyStyles />
    <Art.SnuffedArt width={56} height={56} aria-hidden="true" style={{ color: 'var(--oc-ash)', margin: '0 auto', display: 'block' }} />
    <h1 className="oc-lb-h2" style={{ marginTop: 14 }}>The host’s phone went quiet</h1>
    <p className="oc-lb-lede" role="status">Waiting for the host to reconnect.</p>
    <p className="oc-lb-dim">Ask the host to open the game again, then tap Retry connection.</p>
    <StageActions zone="screen">
      <Button variant="primary" onClick={onRetry}>Retry connection</Button>
      <Button variant="quiet" onClick={onLeave}>Leave the game</Button>
    </StageActions>
  </div>
);

export interface LandingProps {
  playerName: string;
  setPlayerName: (v: string) => void;
  inputRoomId: string;
  setInputRoomId: (v: string) => void;
  onJoin: () => void;
  onHost: () => void;
  /**
   * True until this phone's peer has opened (App: no `peerService.myId` yet). Join and
   * "Open a new room" wait, so a room is never created or joined without an id.
   */
  connecting?: boolean;
  /** A connection problem to show under the form (e.g. the signalling server is unreachable). */
  peerError?: string;
}

/** Landing: enter name + room code to join, or create a room as host. */
export const Landing: React.FC<LandingProps> = ({
  playerName, setPlayerName, inputRoomId, setInputRoomId, onJoin, onHost, connecting = false, peerError,
}) => {
  const ids = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const [codeFocused, setCodeFocused] = useState(false);
  /** Set when "Open a new room" was tapped without a name. */
  const [hostNeedsName, setHostNeedsName] = useState(false);
  /** 'knocking' after Join until the host answers (Landing unmounts) or KNOCK_MS passes. */
  const [knock, setKnock] = useState<'idle' | 'knocking' | 'quiet'>('idle');

  const name = playerName.trim();
  const code = cleanCode(inputRoomId);
  const codeReady = code.length === CODE_LEN;
  const canJoin = !!name && codeReady && !connecting && knock !== 'knocking';

  useEffect(() => { if (name) setHostNeedsName(false); }, [name]);
  // Editing either field after a knock starts over.
  useEffect(() => { setKnock('idle'); }, [name, code]);
  // A definite answer ("no such room") ends the knock at once, so Join is usable again.
  useEffect(() => { if (peerError) setKnock('idle'); }, [peerError]);
  useEffect(() => {
    if (knock !== 'knocking') return;
    const t = window.setTimeout(() => setKnock('quiet'), KNOCK_MS);
    return () => window.clearTimeout(t);
  }, [knock]);

  const hint = peerError
    ? peerError
    : connecting
      ? 'Lighting the candle. One moment while this phone finds the others.'
      : knock === 'knocking'
        ? 'Waiting for the host’s phone to answer.'
        : knock === 'quiet'
          ? `No answer from room ${code}. Check the code with the host, then try again.`
          : hostNeedsName
            ? 'Write your name first, then open a new room.'
            : !name && !code
              ? 'Enter your name and the room code to join.'
              : !name
                ? 'Enter your name to join.'
                : !code
                  ? 'Enter the room code to join.'
                  : !codeReady
                    ? 'Room codes are four letters or numbers. Check the host’s screen.'
                    : '';

  const join = () => {
    if (!name) { nameRef.current?.focus(); return; }
    if (!codeReady) { codeRef.current?.focus(); return; }
    if (!canJoin) return;
    setKnock('knocking');
    onJoin();
  };

  const host = () => {
    if (connecting) return;
    if (!name) { setHostNeedsName(true); nameRef.current?.focus(); return; }
    onHost();
  };

  const joinLabel = connecting
    ? 'Lighting the candle…'
    : knock === 'knocking'
      ? `Knocking at room ${code}…`
      : codeReady && name
        ? `Join room ${code}`
        : 'Join room';

  return (
    <div className="oc-lb oc-lb-center oc-lb-landing">
      <LobbyStyles />
      <House />
      <div className="oc-lb-title">Salem</div>
      <div className="oc-lb-year">1692</div>
      <div className="oc-lb-imprint">A moderator for the table</div>
      <Fleuron />
      <p className="oc-lb-lede">Everyone plays on their own phone. Your cards stay on yours; the host keeps the record.</p>
      <p className="oc-lb-dim">Turn your brightness down. Your neighbours have good eyes.</p>

      {/* The form owns its submit: Join sits right under the code, so it stays usable with the keyboard up (the band hides then). */}
      <form
        className="oc-lb-form"
        noValidate
        onSubmit={(e) => { e.preventDefault(); join(); }}
      >
        <label className="oc-lb-field">
          <span className="oc-lb-label">Your name, as the clerk will write it</span>
          <input
            ref={nameRef}
            className="oc-lb-line"
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            onKeyDown={(e) => {
              // The keyboard's Next key moves on to the room code instead of submitting a half-filled form.
              if (e.key === 'Enter' && !codeReady) { e.preventDefault(); codeRef.current?.focus(); }
            }}
            placeholder="Your name"
            autoComplete="nickname"
            autoCorrect="off"
            spellCheck={false}
            maxLength={24}
            enterKeyHint={codeReady ? 'go' : 'next'}
            aria-describedby={`${ids}-hint`}
          />
        </label>
        <label className="oc-lb-field" style={{ marginBottom: 0 }}>
          <span className="oc-lb-label">Room code, from the host’s screen</span>
          <span className="oc-lb-sorts">
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                aria-hidden="true"
                className={`oc-lb-sort${!code[i] ? ' is-empty' : ''}${codeFocused && i === Math.min(code.length, CODE_LEN - 1) ? ' is-next' : ''}`}
              >
                {code[i] ?? '·'}
              </span>
            ))}
            <input
              ref={codeRef}
              className="oc-lb-codeinput"
              aria-label="Room code"
              aria-describedby={`${ids}-hint`}
              value={code}
              onChange={(e) => setInputRoomId(cleanCode(e.target.value))}
              onFocus={() => setCodeFocused(true)}
              onBlur={() => setCodeFocused(false)}
              inputMode="text"
              autoCapitalize="characters"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="go"
            />
          </span>
        </label>
        <p className="oc-lb-hint" id={`${ids}-hint`} aria-live="polite">{hint}</p>
        <Button type="submit" variant="primary" disabled={!canJoin}>{joinLabel}</Button>
      </form>

      <StageActions zone="screen">
        <div className="oc-lb-host">
          <span>Hosting tonight?</span>
          <Button variant="quiet" onClick={host} disabled={connecting}>Open a new room</Button>
        </div>
      </StageActions>
    </div>
  );
};

export interface LobbyWaitProps {
  gameState: GameState;
  isHost: boolean;
  movePlayer: (index: number, direction: 'up' | 'down') => void;
  startGame: () => void;
}

/** Which table the player count gives (mirrors startGame: <=3 players adds ghosts). */
function modeFor(n: number): { title: string; body: string; over?: boolean } {
  if (n < MIN_PLAYERS) return { title: 'Waiting for players', body: `At least ${MIN_PLAYERS} are needed to begin.` };
  if (n === 2) return { title: 'Small game: 2 players and 2 ghosts', body: 'Seats are fixed: player, ghost, player, ghost. Ghosts hold cards but never act.' };
  if (n === 3) return { title: 'Small game: 3 players and 1 ghost', body: 'A ghost takes the last seat. Small-game rules apply.' };
  if (n > MAX_PLAYERS) {
    return {
      title: `Too many for one table: ${n} players`,
      body: `The rules deal cards for ${MAX_PLAYERS} players at most. ${n - MAX_PLAYERS === 1 ? 'One player' : `${n - MAX_PLAYERS} players`} must leave (from the seat menu on their phone) before the cards can be dealt.`,
      over: true,
    };
  }
  return { title: `Full game: ${n} players`, body: 'Standard rules. Seat order below should match the order around the table.' };
}

/** Lobby: room code, seat list (host can reorder), Start Game (host). */
export const LobbyWait: React.FC<LobbyWaitProps> = ({ gameState, isHost, movePlayer, startGame }) => {
  const players = gameState.players;
  const n = players.length;
  const canReorder = isHost && n > 2;
  const enough = n >= MIN_PLAYERS;
  const tooMany = n > MAX_PLAYERS;
  const mode = modeFor(n);

  const rows: NameRollRow[] = players.map((p, index) => ({
    id: p.id,
    name: p.name,
    status: [
      `Seat ${index + 1}`,
      p.isHost ? 'host' : null,
      p.isDisconnected ? 'offline' : null,
    ].filter(Boolean).join(' · '),
    tone: p.isDisconnected ? 'offline' : 'plain',
    trailing: canReorder ? (
      <span className="oc-lb-arrows">
        <button
          type="button"
          className="oc-lb-arrow"
          onClick={() => movePlayer(index, 'up')}
          disabled={index === 0}
          aria-label={`Move ${p.name} up one seat`}
        >↑</button>
        <button
          type="button"
          className="oc-lb-arrow"
          onClick={() => movePlayer(index, 'down')}
          disabled={index === n - 1}
          aria-label={`Move ${p.name} down one seat`}
        >↓</button>
      </span>
    ) : undefined,
  }));

  const startLabel = tooMany
    ? `${MAX_PLAYERS} players at most`
    : enough
      ? 'Deal the cards and start'
      : `Need ${MIN_PLAYERS - n} more to start`;

  return (
    <div className="oc-lb">
      <LobbyStyles />
      <div className="oc-lb-center" style={{ marginTop: 8 }}>
        <h2 className="oc-lb-h2">{isHost ? 'Your room is open' : 'You are in'}</h2>
        <div className="oc-lb-codewrap"><RoomCode code={gameState.roomId} /></div>
        <p className="oc-lb-wait">
          {isHost ? 'Read this code aloud. Players type it on their own phones.' : 'Room code, for anyone still joining.'}
        </p>
      </div>

      <div className={`oc-lb-mode${mode.over ? ' is-over' : ''}`} role="status">
        <b>{mode.title}</b>
        <p>{mode.body}</p>
      </div>

      <div className="oc-lb-sec">
        <h3>At the table <small>({n})</small></h3>
        {canReorder && <span>Arrows set the seat order</span>}
        {isHost && n === 2 && <span>Seats fixed for 2 players</span>}
      </div>
      <NameRoll rows={rows} aria-label="Players at the table" />

      {isHost ? (
        <StageActions zone="host">
          <Button variant="primary" onClick={startGame} disabled={!enough || tooMany}>{startLabel}</Button>
        </StageActions>
      ) : (
        <StageStatus><span className="oc-lb-pulse">Waiting for the host to deal the cards.</span></StageStatus>
      )}
    </div>
  );
};

/** SETUP phase notice (cards just dealt). */
export const SetupNotice: React.FC = () => (
  <div className="oc-lb oc-lb-center" style={{ padding: '28px 0 12px' }}>
    <LobbyStyles />
    <h2 className="oc-lb-h2">The cards are dealt</h2>
    <p className="oc-lb-lede">Look at your hand below. Shield your screen.</p>
  </div>
);
