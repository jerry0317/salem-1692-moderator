import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  GameState, Player, GamePhase, NetworkMessage, WireMessage,
  MIN_PLAYERS, MAX_PLAYERS, Card, CardType
} from './types';
import { PeerService, clientPeerId, PeerProblem } from './services/peerService';
import { distributeCards } from './utils/gameLogic';
import { INITIAL_GAME_STATE, SALEM_FACTS } from './constants';
import { processPlayerAction } from './logic/actionHandlers';
import {
  advancePhase as advancePhaseLogic,
  resolveNight as resolveNightLogic,
} from './logic/phaseTransitions';
import { screenView } from './logic/view';
import { createLog, nightWaiting } from './logic/rules';
import { randomId } from './logic/random';
import { welcomeWires, markSent, planUpdates, Outbox } from './logic/broadcast';
import { seal, sealAction, SMALL_BUCKET } from './logic/wire';
import {
  makeToken, makeSeatId, makeNonce, hostProof, seatProof, proofMatches, peekGhost as peekGhostLogic,
  hostJoin, hostToggleReopen, hostRejoinHello, hostRejoinFinish, hostLeave, hostDisconnect, unbindConnection,
  seatOfConnection, restoreHostState, expireUnclaimedSeats, PendingChallenge, SeatResult,
} from './logic/session';
import { CandleStage, RunningHead, Sheet, Button } from './ui';
import { Reconnecting, HostLost, Landing, LobbyWait, SetupNotice } from './screens/Lobby';
import { Day } from './screens/Day';
import { Night, NightDamageOverlay } from './screens/Night';
import { Conspiracy } from './screens/Conspiracy';
import { Hand } from './screens/Hand';
import { GameOver } from './screens/GameOver';
import { ScreenProps, stagePhase, candleProgress, headTitle, waitingLine, SeatMenu, RecordLine, HostControls } from './screens/common';
import {
  saveSession, loadSession, clearSession, saveGameState, touchSession
} from './services/sessionStorage';

/** A returning phone gives up "Reconnecting…" for the host-lost screen (which keeps retrying) after this. */
const REJOIN_TIMEOUT_MS = 12000;
/** Auto-retry delays while the host's phone is unreachable (the last one repeats). */
const HOST_RETRY_MS = [2000, 3000, 5000, 8000, 13000, 20000];
/** The host may move a night step on without everyone after this long (timing independent of roles). */
const HOST_OVERRIDE_MS = 60000;
/** Heartbeat period, and how long silence means the other end is gone. */
const HEARTBEAT_MS = 5000;
const SILENCE_MS = 20000;

/** Night steps that wait for every connected living player to seal or choose. */
const SEALED_STEPS: GamePhase[] = [GamePhase.NIGHT_INITIAL_WITCH, GamePhase.NIGHT_WITCH_VOTE, GamePhase.NIGHT_CONSTABLE];

const cleanRoomCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);

/** What the player is told when a room code does not answer. */
const problemText = (code: string, err: unknown): string => {
  const m = err instanceof Error ? err.message : String(err);
  if (m === 'peer-unavailable') return `No room ${code} is open right now. Check the code on the host’s screen.`;
  if (m === 'timeout') return `Room ${code} did not answer. Check the code, and that the host’s phone is awake.`;
  return `Could not reach room ${code}. Try again in a moment.`;
};

/**
 * The "From the record" fact for a step. Picked from public state only (room, phase, turn), so
 * every phone shows the same one and it depends on nobody's role or choice.
 */
const recordFactFor = (roomId: string, phase: GamePhase, turn: number): string => {
  const key = `${roomId}|${phase}|${turn}`;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return SALEM_FACTS[h % SALEM_FACTS.length];
};

const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState>(INITIAL_GAME_STATE);
  const [peerService, setPeerService] = useState<PeerService | null>(null);
  const [peerReady, setPeerReady] = useState(false);
  const [myPlayerId, setMyPlayerId] = useState<string>('');
  const [inputRoomId, setInputRoomId] = useState('');
  const [playerName, setPlayerName] = useState('');
  const [isHost, setIsHost] = useState(false);
  const [myHand, setMyHand] = useState<Card[]>([]);

  // Local UI State
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [hostDisconnected, setHostDisconnected] = useState(false);
  const [isRejoining, setIsRejoining] = useState(false);
  const [showMyHand, setShowMyHand] = useState(false);
  const [showConfetti, setShowConfetti] = useState(false);
  const [ghostPeekModal, setGhostPeekModal] = useState<{ ghostId: string; card: Card } | null>(null);
  // Host refusals ("name taken", "game already started"): shown in a Sheet, never alert().
  const [clerkError, setClerkError] = useState<string | null>(null);
  // Host: a notice about the room itself (its code had to change after a reload).
  const [hostNotice, setHostNotice] = useState<string | null>(null);
  // Landing: why the last join attempt failed (no such room, server unreachable).
  const [peerProblem, setPeerProblem] = useState<string | null>(null);
  // Host: the timed "move on anyway" is available (HOST_OVERRIDE_MS after the step began).
  const [overrideReady, setOverrideReady] = useState(false);
  const [confirmOverride, setConfirmOverride] = useState(false);
  // Client: the only peer we accept state from (the host / room id)
  const hostIdRef = useRef<string>('');
  // Host: debounce for the phase-advance button
  const lastAdvanceRef = useRef(0);

  // Host: the authoritative state, updated synchronously so a handler can reply right after a change.
  const hostStateRef = useRef<GameState>(INITIAL_GAME_STATE);
  // Host: what each seat was last sent (planUpdates), and seat handshakes in progress per connection.
  const outboxRef = useRef<Outbox>(new Map());
  const pendingRef = useRef<Map<string, PendingChallenge>>(new Map());
  // Client: the host proved itself on this connection (handshake) or answered our JOIN.
  const hostVerifiedRef = useRef(false);
  // Client: what our current knock at the host is ('join' = new seat, 'reclaim' = saved seat from
  // the landing, 'rejoin' = automatic return), and the handshake in progress.
  const joinModeRef = useRef<'join' | 'reclaim' | 'rejoin' | null>(null);
  const handshakeRef = useRef<{ seatId: string; nonce: string; token: string } | null>(null);
  // Client: we hold a seat (so a lost host means "host lost", not a failed join).
  const seatedRef = useRef(false);
  const retryAttemptRef = useRef(0);
  const rejoinAttemptRef = useRef(0);
  // Both ends: when each connection last said anything (heartbeat).
  const lastHeardRef = useRef<Map<string, number>>(new Map());
  const bootedRef = useRef(false);

  /** Host: apply a state change now (ref) and render it. Returns the new state. */
  const commit = useCallback((fn: (s: GameState) => GameState): GameState => {
    const prev = hostStateRef.current;
    const next = fn(prev);
    if (next !== prev) {
      hostStateRef.current = next;
      setGameState(next);
    }
    return next;
  }, []);

  // Trigger confetti when game ends
  useEffect(() => {
    if (gameState.phase === GamePhase.GAME_OVER) {
      setShowConfetti(true);
      // Stop confetti after 5 seconds
      const timer = setTimeout(() => setShowConfetti(false), 5000);
      return () => clearTimeout(timer);
    }
  }, [gameState.phase]);

  /** Client: knock at the host for a saved seat (handshake), on an open connection. */
  const sendHello = (ps: PeerService, roomId: string, seatId: string, token: string) => {
    const nonce = makeNonce();
    handshakeRef.current = { seatId, nonce, token };
    ps.send(roomId, { type: 'REJOIN_HELLO', payload: { playerId: seatId, nonce } });
  };

  /** Client: reconnect to the saved room and reclaim the saved seat. */
  const startRejoin = useCallback((ps: PeerService) => {
    const session = loadSession();
    if (!session || session.isHost || !session.roomId || !session.token) return false;
    const attempt = ++rejoinAttemptRef.current;
    hostIdRef.current = session.roomId;
    hostVerifiedRef.current = false;
    joinModeRef.current = 'rejoin';
    ps.connect(session.roomId).then(() => {
      if (attempt !== rejoinAttemptRef.current || joinModeRef.current !== 'rejoin') return;
      sendHello(ps, session.roomId, session.playerId, session.token!);
    }).catch(() => {
      if (attempt !== rejoinAttemptRef.current) return; // a newer attempt took over
      // Host not reachable yet: the host-lost screen keeps retrying.
      if (joinModeRef.current === 'rejoin') joinModeRef.current = null;
      setIsRejoining(false);
      setHostDisconnected(true);
    });
    return true;
  }, []);

  // Initialize Peer Service with session recovery
  useEffect(() => {
    const existingSession = loadSession();
    const resumingHost = !!(existingSession?.isHost && existingSession.roomId);
    const resumingClient = !!(existingSession && !existingSession.isHost && existingSession.roomId && existingSession.token);

    // Host: keep the room code (it is the host's PeerJS id). Returning player: a fresh long random
    // id (the seat is reclaimed with the handshake, not by id). New visitor: a 4-character room code,
    // so this phone can open a room.
    const ps = resumingHost
      ? new PeerService(existingSession!.roomId, true)
      : new PeerService(resumingClient ? clientPeerId() : undefined);
    setPeerService(ps);
    bootedRef.current = false;

    ps.onOpen((id) => {
      setPeerReady(true);
      setPeerProblem(null);
      if (bootedRef.current) {
        // A later 'open' (reconnect to the signalling server): only the room code may need syncing.
        if (hostStateRef.current.players.some(p => p.isHost)) commit(prev => ({ ...prev, roomId: id }));
        return;
      }
      bootedRef.current = true;
      if (resumingHost && existingSession) {
        setIsHost(true);
        setPlayerName(existingSession.playerName);
        const saved = existingSession.gameState;
        const hostSeat = saved?.players.find(p => p.isHost);
        if (saved && hostSeat) {
          const restored = restoreHostState(saved, id);
          hostStateRef.current = restored;
          setGameState(restored);
          setMyPlayerId(hostSeat.id);
          setMyHand(hostSeat.cards);
          saveSession({ roomId: id });
        } else {
          // Nothing to restore (should not happen): start a fresh room as host.
          clearSession();
          setIsHost(false);
          commit(prev => ({ ...prev, roomId: id }));
        }
      } else if (resumingClient && existingSession) {
        setIsRejoining(true);
        seatedRef.current = true;
        setPlayerName(existingSession.playerName);
        setInputRoomId(existingSession.roomId);
        startRejoin(ps);
      } else {
        commit(prev => ({ ...prev, roomId: id }));
      }
    });

    ps.onIdChanged((newId, oldId) => {
      if (!resumingHost) return;
      setHostNotice(`Room ${oldId} could not be reopened, so this room is now ${newId}. Seated players need the new code to find the room again.`);
    });

    ps.onProblem((p: PeerProblem) => {
      if (p.type === 'network') setPeerProblem('Cannot reach the game server. Check this phone’s internet connection.');
    });

    // Handle host disconnect (for clients)
    ps.onHostDisconnect(() => {
      hostVerifiedRef.current = false;
      handshakeRef.current = null;
      if (seatedRef.current) {
        setHostDisconnected(true);
      } else if (joinModeRef.current) {
        joinModeRef.current = null;
        setPeerProblem('The host’s phone closed the connection. Try again.');
      }
    });

    return () => {
      ps.destroy();
    };
  }, [commit, startRejoin]);

  // Client: a return that gets no answer gives way to the host-lost screen, which keeps retrying.
  useEffect(() => {
    if (!isRejoining) return;
    const t = setTimeout(() => {
      if (joinModeRef.current === 'rejoin') joinModeRef.current = null;
      setIsRejoining(false);
      setHostDisconnected(true);
    }, REJOIN_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [isRejoining]);

  // Client: while the host is unreachable, try again on a backoff (the Retry button tries at once).
  const [retryTick, setRetryTick] = useState(0);
  useEffect(() => {
    if (!hostDisconnected || isHost || !peerService) return;
    const n = retryAttemptRef.current;
    const delay = HOST_RETRY_MS[Math.min(n, HOST_RETRY_MS.length - 1)];
    const t = setTimeout(() => {
      retryAttemptRef.current = n + 1;
      startRejoin(peerService);
      setRetryTick(x => x + 1);
    }, delay);
    return () => clearTimeout(t);
  }, [hostDisconnected, isHost, peerService, retryTick, startRejoin]);

  // Host Logic: Handle Incoming Messages
  const handleHostMessage = useCallback((connId: string, msg: NetworkMessage) => {
    if (!isHost || !peerService) return;
    const send = (m: NetworkMessage | WireMessage) => peerService.send(connId, m);
    const refuse = (e: SeatResult['error']) => { if (e) send({ type: 'ERROR', payload: e }); };
    const sendWelcome = (state: GameState, seatId: string, token?: string) => {
      // Padded to the same sizes as every other seat's payloads (logic/wire.ts).
      const w = welcomeWires(state, seatId, token);
      send({ type: 'WELCOME', payload: { wire: w.welcome } });
      send({ type: 'UPDATE_HAND', payload: { wire: w.hand } });
      markSent(outboxRef.current, state, seatId, connId);
    };
    const payload = (msg as { payload?: any }).payload || {};

    switch (msg.type) {
      case 'JOIN': {
        const out: { r?: SeatResult } = {};
        const seatId = makeSeatId();
        const token = makeToken();
        const next = commit(prev => (out.r = hostJoin(prev, connId, payload.name, seatId, token)).state);
        if (out.r?.error) refuse(out.r.error);
        else if (out.r?.welcome) sendWelcome(next, out.r.welcome.seatId, out.r.welcome.token);
        break;
      }
      case 'REJOIN_HELLO': {
        const r = hostRejoinHello(hostStateRef.current, payload.playerId, payload.nonce, makeNonce());
        if (!r.challenge) { refuse(r.error); break; }
        pendingRef.current.set(connId, r.challenge.pending);
        send({ type: 'REJOIN_CHALLENGE', payload: { nonce: r.challenge.pending.hostNonce, proof: r.challenge.proof } });
        break;
      }
      case 'REJOIN': {
        const pending = pendingRef.current.get(connId);
        pendingRef.current.delete(connId);
        const matching = pending && pending.seatId === payload.playerId ? pending : undefined;
        const out: { r?: SeatResult } = {};
        const next = commit(prev => (out.r = hostRejoinFinish(prev, connId, matching, payload.proof)).state);
        if (out.r?.error) refuse(out.r.error);
        else if (out.r?.welcome) sendWelcome(next, out.r.welcome.seatId);
        break;
      }
      case 'LEAVE': {
        // Bound to the sender's connection: you can only remove yourself.
        commit(prev => hostLeave(prev, connId));
        break;
      }
      case 'ACTION': {
        const { action, data } = payload;
        // Identity comes from the connection (bound only after JOIN or the handshake), never the payload.
        const sender = seatOfConnection(hostStateRef.current, connId);
        if (!sender) break;
        if (action === 'PEEK_GHOST') {
          const out: { type: CardType | null } = { type: null };
          commit(prev => { const r = peekGhostLogic(prev, sender.id, data?.ghostId); out.type = r.type; return r.state; });
          if (out.type) send(seal({ type: 'PEEK_RESULT', payload: { ghostId: String(data?.ghostId), type: out.type } }, SMALL_BUCKET));
          break;
        }
        commit(prev => processPlayerAction(prev, sender.id, String(action), data));
        break;
      }
    }
  }, [isHost, peerService, commit]);

  // Client Logic: Handle Incoming Messages
  const handleClientMessage = useCallback((connId: string, msg: NetworkMessage) => {
    if (isHost || !peerService) return;
    // Only the host we connected to may push state to us.
    if (!hostIdRef.current || connId !== hostIdRef.current) return;

    switch (msg.type) {
      case 'REJOIN_CHALLENGE': {
        const hs = handshakeRef.current;
        if (!hs) return;
        const { nonce, proof } = msg.payload || ({} as any);
        if (typeof nonce !== 'string' || !proofMatches(String(proof), hostProof(hs.token, hs.seatId, hs.nonce, nonce))) {
          // Whoever answers at this room code does not know our seat: not our host (or an old room).
          handshakeRef.current = null;
          if (joinModeRef.current === 'reclaim') {
            // From the landing with an old seat: ask for a new seat instead.
            joinModeRef.current = 'join';
            peerService.send(connId, { type: 'JOIN', payload: { name: playerName.trim() } });
            return;
          }
          joinModeRef.current = null;
          peerService.drop(connId);
          setIsRejoining(false);
          setHostDisconnected(true);
          return;
        }
        hostVerifiedRef.current = true;
        peerService.send(connId, { type: 'REJOIN', payload: { playerId: hs.seatId, proof: seatProof(hs.token, hs.seatId, hs.nonce, nonce) } });
        break;
      }
      case 'WELCOME': {
        // A WELCOME counts only as the answer to our own JOIN, or after the host proved itself.
        if (!hostVerifiedRef.current && joinModeRef.current !== 'join') return;
        const token = msg.payload.token || (hostVerifiedRef.current ? handshakeRef.current?.token : undefined);
        hostVerifiedRef.current = true;
        joinModeRef.current = null;
        handshakeRef.current = null;
        seatedRef.current = true;
        retryAttemptRef.current = 0;
        setMyPlayerId(msg.payload.playerId);
        setGameState(msg.payload.gameState);
        setIsRejoining(false);
        setHostDisconnected(false);
        setPeerProblem(null);
        // Save session for future reconnection
        saveSession({
          playerId: msg.payload.playerId,
          playerName: playerName || loadSession()?.playerName || '',
          roomId: connId,
          isHost: false,
          ...(token ? { token } : {})
        });
        break;
      }
      case 'UPDATE_STATE':
        if (!hostVerifiedRef.current) return;
        setGameState(msg.payload.gameState);
        touchSession();
        break;
      case 'PEEK_RESULT':
        if (!hostVerifiedRef.current) return;
        setGhostPeekModal({ ghostId: msg.payload.ghostId, card: { id: '', type: msg.payload.type, isRevealed: false } });
        break;
      case 'UPDATE_HAND':
        if (!hostVerifiedRef.current) return;
        setMyHand(msg.payload.cards);
        break;
      case 'ERROR': {
        const code = msg.payload?.code;
        const message = String(msg.payload?.message || 'The host could not do that.');
        const mode = joinModeRef.current;
        if ((code === 'unknown-seat' || code === 'bad-proof') && mode === 'reclaim') {
          // Our saved seat is not in this room: ask for a new one.
          handshakeRef.current = null;
          joinModeRef.current = 'join';
          peerService.send(connId, { type: 'JOIN', payload: { name: playerName.trim() } });
          return;
        }
        if ((code === 'unknown-seat' || code === 'bad-proof') && mode === 'rejoin') {
          // The seat is gone for good (new room, or the game was reset): back to the landing.
          handshakeRef.current = null;
          joinModeRef.current = null;
          seatedRef.current = false;
          hostVerifiedRef.current = false;
          clearSession();
          setMyPlayerId('');
          setIsRejoining(false);
          setHostDisconnected(false);
          setGameState(INITIAL_GAME_STATE);
          setClerkError(message);
          return;
        }
        if (mode === 'join' || mode === 'reclaim') joinModeRef.current = null;
        setIsRejoining(false);
        setClerkError(message);
        break;
      }
    }
  }, [isHost, playerName, peerService]);

  // Attach Listeners
  useEffect(() => {
    if (!peerService) return;
    peerService.onMessage((id, msg) => {
      lastHeardRef.current.set(id, Date.now());
      // Heartbeat (same for every phone, carries nothing): answered here, never reaches the game.
      if (msg?.type === 'PING') { if (!isHost && id === hostIdRef.current) peerService.send(id, { type: 'PONG' }); return; }
      if (msg?.type === 'PONG') return;
      if (isHost) handleHostMessage(id, msg);
      else handleClientMessage(id, msg);
    });

    if (isHost) {
      // A phone opened a connection: whatever seat that peer id held is unbound until it proves itself.
      peerService.onConnectionOpen((connId) => {
        pendingRef.current.delete(connId);
        lastHeardRef.current.set(connId, Date.now());
        commit(prev => unbindConnection(prev, connId));
      });
      // Handle player disconnections (host only)
      peerService.onDisconnect((connId) => {
        pendingRef.current.delete(connId);
        commit(prev => hostDisconnect(prev, connId));
      });
    }
  }, [peerService, isHost, handleHostMessage, handleClientMessage, commit]);

  // Heartbeat. WebRTC often never reports a phone that slept or walked out of range (the
  // connection stays half-open), so both ends listen for silence instead.
  //  - Host: PING every bound phone every HEARTBEAT_MS; a phone silent for SILENCE_MS is dropped
  //    and marked offline (the night gates stop waiting for it; its phone reclaims the seat later).
  //  - Host, after its own reload: seats whose phones have not reclaimed them within SILENCE_MS
  //    are marked offline too (logic/session expireUnclaimedSeats).
  //  - Phone: a host silent for SILENCE_MS is treated as lost (reconnect with backoff).
  // The timing is the same for everyone and the messages are empty, so they carry no secret.
  useEffect(() => {
    if (!peerService) return;
    let unclaimedSince = 0;
    const t = setInterval(() => {
      const now = Date.now();
      if (isHost) {
        const unclaimed = hostStateRef.current.players.some(p => !p.isHost && !p.isGhost && !p.peerId && !p.isDisconnected);
        if (!unclaimed) unclaimedSince = 0;
        else if (!unclaimedSince) unclaimedSince = now;
        else if (now - unclaimedSince > SILENCE_MS) { unclaimedSince = 0; commit(prev => expireUnclaimedSeats(prev)); }
        for (const p of hostStateRef.current.players) {
          if (p.isHost || p.isGhost || !p.peerId) continue;
          const heard = lastHeardRef.current.get(p.peerId) ?? 0;
          if (now - heard > SILENCE_MS) {
            const connId = p.peerId;
            peerService.drop(connId);
            pendingRef.current.delete(connId);
            commit(prev => hostDisconnect(prev, connId));
          } else {
            peerService.send(p.peerId, { type: 'PING' });
          }
        }
      } else if (seatedRef.current && hostVerifiedRef.current && hostIdRef.current) {
        const heard = lastHeardRef.current.get(hostIdRef.current) ?? 0;
        if (now - heard > SILENCE_MS) {
          hostVerifiedRef.current = false;
          handshakeRef.current = null;
          peerService.drop(hostIdRef.current);
          setHostDisconnected(true);
        }
      }
    }, HEARTBEAT_MS);
    return () => clearInterval(t);
  }, [peerService, isHost, commit]);

  // Save game state for host (for session recovery), lobby included.
  useEffect(() => {
    if (isHost && gameState.players.length > 0) {
      saveGameState(gameState);
    }
  }, [isHost, gameState]);

  // Send State Updates (Host Only): each player gets their own redacted view over their own
  // connection, and only when their own payload changed (logic/broadcast.ts).
  useEffect(() => {
    if (!isHost || !peerService) return;
    const me = gameState.players.find(p => p.id === myPlayerId);
    if (me) setMyHand(me.cards);
    for (const m of planUpdates(gameState, outboxRef.current, myPlayerId)) {
      const ok = peerService.send(m.peerId, { type: m.type, payload: { wire: m.wire } });
      // Not delivered (connection already gone): forget it, so the next change resends in full.
      if (!ok) outboxRef.current.delete(m.seatId);
    }
  }, [gameState, isHost, peerService, myPlayerId]);

  // Host: the timed override for a night step that someone never seals (half-open phone, walked away).
  useEffect(() => {
    setOverrideReady(false);
    setConfirmOverride(false);
    if (!isHost) return;
    const t = setTimeout(() => setOverrideReady(true), HOST_OVERRIDE_MS);
    return () => clearTimeout(t);
  }, [gameState.phase, gameState.turnCounter, isHost]);

  // --- HOST ACTIONS ---

  // Move player up or down in the player list (affects seating order)
  const movePlayer = (index: number, direction: 'up' | 'down') => {
    if (!isHost) return;
    commit(prev => {
      if (prev.phase !== GamePhase.LOBBY) return prev;
      const newIndex = direction === 'up' ? index - 1 : index + 1;
      if (newIndex < 0 || newIndex >= prev.players.length) return prev;
      const newPlayers = [...prev.players];
      [newPlayers[index], newPlayers[newIndex]] = [newPlayers[newIndex], newPlayers[index]];
      return { ...prev, players: newPlayers };
    });
  };

  // Helper to create a ghost entity for 2-3 player mode
  const createGhost = (name: string): Player => ({
    id: `ghost-${randomId(10)}`,
    name,
    peerId: '',
    isHost: false,
    isDead: false,
    hasBlackCat: false,
    cards: [],
    hasRevealedWitch: false,
    immune: false,
    isGhost: true,
  });

  const startGame = () => {
    commit(prev => {
      const n = prev.players.length;
      if (prev.phase !== GamePhase.LOBBY || n < MIN_PLAYERS || n > MAX_PLAYERS) return prev;
      const isSmallGame = n <= 3;
      // 2 players: P1, Ghost 1, P2, Ghost 2. 3 players: a ghost after the last player (R12.1).
      const allEntities = n === 2
        ? [prev.players[0], createGhost('Ghost 1'), prev.players[1], createGhost('Ghost 2')]
        : n === 3 ? [...prev.players, createGhost('Ghost')] : [...prev.players];
      const ghosts = allEntities.length - n;
      const startMessage = isSmallGame
        ? `The cards are dealt: ${n} players and ${ghosts === 1 ? 'one ghost' : `${ghosts} ghosts`}.`
        : `The cards are dealt to ${n} players.`;
      return {
        ...prev,
        phase: GamePhase.SETUP,
        players: distributeCards(allEntities),
        isSmallGameMode: isSmallGame,
        fakeVotes: {},
        logs: [...prev.logs, createLog(startMessage)],
      };
    });
  };

  // Phase transition wrappers - call pure functions from phaseTransitions.ts
  const advancePhase = () => {
    // Phase-guarded + debounced: a double click can never skip a phase.
    const now = Date.now();
    if (now - lastAdvanceRef.current < 800) return;
    lastAdvanceRef.current = now;
    // (Finishing the Conspiracy is confirmed first in HostControls' Sheet.)
    const expected = hostStateRef.current.phase;
    commit(prev => advancePhaseLogic(prev, expected));
  };

  const resolveNight = (targetDies: boolean) => {
    commit(prev => resolveNightLogic(prev, targetDies));
  };

  // --- CLIENT ACTIONS ---

  const joinGame = () => {
    if (!peerService || !peerReady) return;
    const roomId = cleanRoomCode(inputRoomId);
    const name = playerName.trim();
    if (roomId.length !== 4 || !name) return;
    if (joinModeRef.current) return; // already knocking
    setPeerProblem(null);
    hostIdRef.current = roomId;
    hostVerifiedRef.current = false;
    seatedRef.current = false;

    // A saved seat under this name (this phone was seated before): try to reclaim it with the
    // handshake first; the host answers "no such seat" if it is a different room, and we JOIN.
    const session = loadSession();
    const reclaim = session && !session.isHost && session.token && session.playerName === name ? session : null;
    joinModeRef.current = reclaim ? 'reclaim' : 'join';

    peerService.connect(roomId).then(() => {
      if (hostIdRef.current !== roomId || !joinModeRef.current) return;
      if (reclaim) sendHello(peerService, roomId, reclaim.playerId, reclaim.token!);
      else peerService.send(roomId, { type: 'JOIN', payload: { name } });
    }).catch((err) => {
      if (hostIdRef.current !== roomId) return;
      joinModeRef.current = null;
      setPeerProblem(problemText(roomId, err));
    });
  };

  const leaveGame = () => {
    if (peerService && hostIdRef.current && myPlayerId && !isHost) {
      // Notify host of intentional leave
      peerService.send(hostIdRef.current, { type: 'LEAVE', payload: {} });
    }
    // Clear session and reset state
    clearSession();
    peerService?.destroy();
    setPeerService(null);
    setGameState(INITIAL_GAME_STATE);
    setMyPlayerId('');
    setIsHost(false);
    setMyHand([]);
    setPlayerName('');
    setHostDisconnected(false);
    // Reload to get fresh peer connection
    window.location.reload();
  };

  /** Host: run my own action on the authoritative state (same engine call as a phone's ACTION). */
  const hostAct = (action: string, data: any) => {
    if (action === 'PEEK_GHOST') {
      const out: { type: CardType | null } = { type: null };
      const ghostId = String(data?.ghostId ?? '');
      commit(prev => { const r = peekGhostLogic(prev, myPlayerId, ghostId); out.type = r.type; return r.state; });
      if (out.type) setGhostPeekModal({ ghostId, card: { id: '', type: out.type, isRevealed: false } });
      return;
    }
    commit(prev => processPlayerAction(prev, myPlayerId, action, data));
  };

  const sendAction = (action: string, data: any) => {
    if (!peerService) return;
    if (isHost) hostAct(action, data);
    else if (hostIdRef.current) peerService.send(hostIdRef.current, sealAction(action, data) as WireMessage);
    setSelectedPlayerId(null);
    setSelectedCardId(null);
  };

  // Ghost peek (R12.2). A client asks the host, which answers privately with PEEK_RESULT (type
  // only). The host answers itself from the authoritative state with the same engine call
  // (logic/session peekGhost: reshuffle + public log): its screens only get the redacted view,
  // where every ghost card is blank.
  const peekGhost = (ghostId: string) => sendAction('PEEK_GHOST', { ghostId });


  // --- RENDER HELPERS ---

  // Everything this phone renders comes from the redacted view: the host's screen shows only what
  // the host-as-player may know (same view the phones get). Never read `gameState` for display.
  const { viewState, myPlayer } = screenView(gameState, myPlayerId, isHost);

  // Theme mode: Dark for private actions (nights, conspiracy, viewing hidden cards)
  // Light for public state (lobby, day, game over)
  const isDarkMode =
    gameState.phase === GamePhase.NIGHT_INITIAL_WITCH ||
    gameState.phase === GamePhase.NIGHT_WITCH_VOTE ||
    gameState.phase === GamePhase.NIGHT_CONSTABLE ||
    gameState.phase === GamePhase.NIGHT_CONFESSION ||
    gameState.phase === GamePhase.NIGHT_RESOLUTION ||
    gameState.phase === GamePhase.CONSPIRACY ||
    showMyHand;

  const cancelRejoin = () => {
    clearSession();
    setIsRejoining(false);
    window.location.reload();
  };

  const retryConnection = () => {
    if (!peerService) return;
    retryAttemptRef.current = 0;
    startRejoin(peerService);
  };

  const createRoom = () => {
    const id = peerService?.myId || '';
    if (!id || !peerReady) return;
    const hostName = playerName.trim() || 'Host';
    // The host's seat id is the room code it opened (public anyway).
    const hostPlayer: Player = {
      id,
      name: hostName,
      peerId: id,
      isHost: true,
      isDead: false,
      hasBlackCat: false,
      cards: [],
      hasRevealedWitch: false,
      immune: false,
      isDisconnected: false
    };
    setIsHost(true);
    setMyPlayerId(id);
    commit(prev => ({
      ...prev,
      players: [hostPlayer],
      playerTokens: {},
      roomId: id,
      logs: [],
    }));
    // Save host session
    saveSession({
      playerId: id,
      playerName: hostName,
      roomId: id,
      isHost: true
    });
  };

  // --- VIEWS ---

  // Host refusals, as a dismissable Sheet on every view.
  const errorSheet = (
    <Sheet
      open={!!clerkError}
      kicker="From the host"
      title="The clerk could not do that"
      onDismiss={() => setClerkError(null)}
      initialFocus="first-action"
      actions={<Button variant="quiet" onClick={() => setClerkError(null)}>OK</Button>}
    >
      <p>{clerkError}</p>
    </Sheet>
  );
  const noticeSheet = (
    <Sheet
      open={!!hostNotice}
      kicker="Your room"
      title="The room code changed"
      onDismiss={() => setHostNotice(null)}
      initialFocus="first-action"
      actions={<Button variant="quiet" onClick={() => setHostNotice(null)}>OK</Button>}
    >
      <p>{hostNotice}</p>
    </Sheet>
  );

  // Pre-game screens (no room yet): bare lobby ground, no candle; the band appears only when a screen puts something in it.
  const bare = (children: React.ReactNode) => (
    <>
      <CandleStage
        phase="lobby"
        hideCandle
        header={<RunningHead phase="lobby" title="Salem 1692" />}
      >
        {children}
      </CandleStage>
      {errorSheet}
    </>
  );

  if (isRejoining) return bare(<Reconnecting onCancel={cancelRejoin} />);
  if (hostDisconnected && !isHost) return bare(<HostLost onRetry={retryConnection} onLeave={leaveGame} />);
  if (gameState.phase === GamePhase.LOBBY && !isHost && !myPlayerId) {
    return bare(
      <Landing
        playerName={playerName}
        setPlayerName={setPlayerName}
        inputRoomId={inputRoomId}
        setInputRoomId={setInputRoomId}
        onJoin={joinGame}
        onHost={createRoom}
        connecting={!peerReady}
        peerError={peerProblem ?? undefined}
      />
    );
  }

  const phase = gameState.phase;
  const sp = stagePhase(phase);
  const townDawn = phase === GamePhase.GAME_OVER && viewState.winner === 'TOWN_WIN';
  const seatIndex = viewState.players.findIndex(p => p.id === myPlayerId);
  const ghosts = viewState.players.filter(p => p.isGhost).length;
  const header = (
    <RunningHead
      phase={sp}
      dawn={townDawn}
      title={headTitle(phase, viewState.turnCounter, viewState.winner)}
      seat={myPlayer ? (
        <SeatMenu
          me={myPlayer}
          seat={seatIndex >= 0 ? seatIndex + 1 : undefined}
          seats={viewState.players.length}
          isHost={isHost}
          isSmallGame={viewState.isSmallGameMode}
          ghosts={ghosts}
          roomId={viewState.roomId}
          onLeave={leaveGame}
          offlineSeats={isHost && phase !== GamePhase.LOBBY ? gameState.players
            .filter(p => !p.isHost && !p.isGhost && p.isDisconnected)
            .map(p => ({ id: p.id, name: p.name, reopened: (gameState.reopenedSeats || []).includes(p.id) })) : undefined}
          onToggleReopen={isHost ? (id: string) => commit(prev => hostToggleReopen(prev, id)) : undefined}
        />
      ) : undefined}
    />
  );
  // Secret night steps and Confession: the host waits for all connected living players, counted
  // from the authoritative state (membership, not counts). After HOST_OVERRIDE_MS the host may
  // move on anyway (a phone that never answers); that timing depends on nobody's role or choice.
  const stillChoosing = isHost && (SEALED_STEPS.includes(phase) || phase === GamePhase.NIGHT_CONFESSION)
    ? nightWaiting(gameState).length : 0;
  const waitingFor = SEALED_STEPS.includes(phase) ? stillChoosing : 0;
  const overrideButton = isHost && overrideReady && stillChoosing > 0 ? (
    <Button variant="quiet" onClick={() => setConfirmOverride(true)}>Move on without them</Button>
  ) : undefined;
  const overrideSheet = (
    <Sheet
      open={confirmOverride && !!overrideButton}
      kicker="Host"
      title={`Move on without ${stillChoosing === 1 ? 'one player' : `${stillChoosing} players`}?`}
      onDismiss={() => setConfirmOverride(false)}
      initialFocus="first-action"
      actions={<>
        <Button variant="quiet" onClick={() => setConfirmOverride(false)}>Keep waiting</Button>
        <Button variant="primary" onClick={() => { setConfirmOverride(false); advancePhase(); }}>Move on</Button>
      </>}
    >
      <p>Anyone who has not chosen yet loses their choice for this step. Use this only for a phone that has gone quiet.</p>
    </Sheet>
  );
  const stage = (children: React.ReactNode) => (
    <>
      <CandleStage
        phase={sp}
        progress={candleProgress(viewState.turnCounter)}
        snuffed={phase === GamePhase.GAME_OVER ? !townDawn : undefined}
        dawn={townDawn}
        header={header}
        gamePhase={phase}
        room={viewState.roomId}
        // Same line on every phone (public phase only); the host has its controls instead.
        fallbackStatus={isHost ? undefined : waitingLine(phase)}
      >
        {isHost && <HostControls
          phase={phase}
          advancePhase={advancePhase}
          waitingFor={waitingFor}
          // In Confession the screen owns the host zone, so Night gets the override button instead.
          secondary={phase === GamePhase.NIGHT_CONFESSION ? undefined : overrideButton}
        />}
        {children}
      </CandleStage>
      {errorSheet}
      {noticeSheet}
      {overrideSheet}
    </>
  );

  if (phase === GamePhase.GAME_OVER) {
    return stage(<GameOver gameState={viewState} showConfetti={showConfetti} isHost={isHost} />);
  }

  if (phase === GamePhase.LOBBY) {
    return stage(<LobbyWait gameState={viewState} isHost={isHost} movePlayer={movePlayer} startGame={startGame} />);
  }

  // --- MAIN GAME VIEW ---
  const screen: ScreenProps = {
    gameState: viewState, myPlayerId, myPlayer, myHand, isHost, isDarkMode, sendAction, advancePhase,
    selectedPlayerId, setSelectedPlayerId, selectedCardId, setSelectedCardId,
  };

  // Screens add no outer horizontal padding: the stage's inner column is the only width wrapper.
  return stage(
    <>
      <RecordLine logs={viewState.logs} />
      {phase === GamePhase.SETUP && <SetupNotice />}
      <Night
        {...screen}
        currentDisplayFact={recordFactFor(viewState.roomId, phase, viewState.turnCounter)}
        resolveNight={resolveNight}
        confessionWaitingFor={isHost && phase === GamePhase.NIGHT_CONFESSION ? stillChoosing : undefined}
        confessionHostSecondary={phase === GamePhase.NIGHT_CONFESSION ? overrideButton : undefined}
      />
      {phase === GamePhase.CONSPIRACY && <Conspiracy {...screen} />}
      {phase === GamePhase.DAY && (
        <Day {...screen} ghostPeekModal={ghostPeekModal} setGhostPeekModal={setGhostPeekModal} peekGhost={peekGhost} />
      )}
      <NightDamageOverlay gameState={viewState} myPlayerId={myPlayerId} sendAction={sendAction} />
      <Hand {...screen} showMyHand={showMyHand} setShowMyHand={setShowMyHand} />
    </>
  );
};

export default App;
