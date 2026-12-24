import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  GameState, Player, GamePhase, NetworkMessage,
  MIN_PLAYERS, Card, CardType
} from './types';
import { PeerService } from './services/peerService';
import { distributeCards, checkWinCondition, shuffle } from './utils/gameLogic';
import {
  PHASE_TITLES, CARD_DESCRIPTIONS, INITIAL_GAME_STATE,
  SALEM_FACTS, NIGHT_KILL_MESSAGES, WITCH_FOUND_MESSAGES,
  ALL_CARDS_REVEALED_MESSAGES, DYNAMIC_FACTS, getRandomMessage
} from './constants';
import { processPlayerAction } from './logic/actionHandlers';
import {
  advancePhase as advancePhaseLogic,
  resolveNight as resolveNightLogic,
  applyNightDamage as applyNightDamageLogic,
} from './logic/phaseTransitions';
import { redactStateFor } from './logic/view';
import { makeToken, peekGhostCard } from './logic/session';
import { CandleStage, RunningHead } from './ui';
import { Reconnecting, HostLost, Landing, LobbyWait, SetupNotice } from './screens/Lobby';
import { Day } from './screens/Day';
import { Night, NightDamageOverlay } from './screens/Night';
import { Conspiracy } from './screens/Conspiracy';
import { Hand } from './screens/Hand';
import { GameOver } from './screens/GameOver';
import { ScreenProps, stagePhase, candleProgress, HeadStatus, LogStrip, HostControls } from './screens/common';
import {
  saveSession, loadSession, clearSession, saveGameState, touchSession
} from './services/sessionStorage';

const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState>(INITIAL_GAME_STATE);
  const [peerService, setPeerService] = useState<PeerService | null>(null);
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
  const [conspiracyModal, setConspiracyModal] = useState(false);
  const [showMyHand, setShowMyHand] = useState(false);
  const [currentDisplayFact, setCurrentDisplayFact] = useState('');
  const [showConfetti, setShowConfetti] = useState(false);
  const [nightDamageSelectedCards, setNightDamageSelectedCards] = useState<string[]>([]);
  const [ghostPeekModal, setGhostPeekModal] = useState<{ ghostId: string; card: Card } | null>(null);
  // Client: the only peer we accept state from (the host / room id)
  const hostIdRef = useRef<string>('');
  // Host: debounce for the phase-advance button
  const lastAdvanceRef = useRef(0);

  // Refresh the "Did you know?" fact when phase changes - compute once and store
  useEffect(() => {
    const alivePlayers = gameState.players.filter(p => !p.isDead && !p.isDisconnected);

    // 30% chance to use a dynamic fact if we have players
    if (alivePlayers.length > 0 && Math.random() < 0.3) {
      const dynamicFact = DYNAMIC_FACTS[Math.floor(Math.random() * DYNAMIC_FACTS.length)];
      const randomPlayer = alivePlayers[Math.floor(Math.random() * alivePlayers.length)];
      setCurrentDisplayFact(dynamicFact.replace('{player}', randomPlayer.name));
    } else {
      const factIndex = Math.floor(Math.random() * SALEM_FACTS.length);
      setCurrentDisplayFact(SALEM_FACTS[factIndex]);
    }
  }, [gameState.phase]);

  // Trigger confetti when game ends
  useEffect(() => {
    if (gameState.phase === GamePhase.GAME_OVER) {
      setShowConfetti(true);
      // Stop confetti after 5 seconds
      const timer = setTimeout(() => setShowConfetti(false), 5000);
      return () => clearTimeout(timer);
    }
  }, [gameState.phase]);

  // Initialize Peer Service with session recovery
  useEffect(() => {
    const existingSession = loadSession();

    // For host, use stored roomId as peer ID (room code = host's peer ID)
    // For client, use stored playerId
    // For new users, generate a new ID
    let peerId: string | undefined;
    if (existingSession?.isHost && existingSession.roomId) {
      peerId = existingSession.roomId; // Host must keep same room code
    } else if (existingSession?.playerId) {
      peerId = existingSession.playerId;
    }

    const ps = new PeerService(peerId);
    setPeerService(ps);

    // Handle peer open
    ps.onOpen((id) => {
      // Attempt to rejoin if we have a valid session
      if (existingSession && existingSession.roomId && existingSession.playerName) {
        if (existingSession.isHost) {
          // Host: restore game state
          setIsHost(true);
          setMyPlayerId(id);
          setPlayerName(existingSession.playerName);

          if (existingSession.gameState) {
            // Update the game state with current peer ID in case it changed
            const restoredState = {
              ...existingSession.gameState,
              roomId: id,
              players: existingSession.gameState.players.map(p =>
                p.isHost ? { ...p, id: id, peerId: id } : p
              )
            };
            setGameState(restoredState);

            // Restore hand for host
            const hostPlayer = existingSession.gameState.players.find(p => p.isHost);
            if (hostPlayer) {
              setMyHand(hostPlayer.cards);
            }

            // Update saved session with new ID if it changed
            if (id !== existingSession.roomId) {
              saveSession({ roomId: id, playerId: id });
            }
          } else {
            setGameState(prev => ({ ...prev, roomId: id }));
          }
        } else {
          // Client: attempt to rejoin the room
          setIsRejoining(true);
          setPlayerName(existingSession.playerName);
          hostIdRef.current = existingSession.roomId;
          ps.connect(existingSession.roomId, {});
          setTimeout(() => {
            ps.send(existingSession.roomId, {
              type: 'REJOIN',
              payload: { name: existingSession.playerName, playerId: existingSession.playerId, token: existingSession.token }
            });
          }, 1500);
        }
      } else {
        // New user - just set the room ID
        setGameState(prev => ({ ...prev, roomId: id }));
      }
    });

    // Handle host disconnect (for clients)
    ps.onHostDisconnect(() => {
      setHostDisconnected(true);
    });

    return () => {
      ps.destroy();
    };
  }, []);

  // Sync Room ID when generated
  useEffect(() => {
      if (peerService?.myId && isHost) {
          setGameState(prev => ({ ...prev, roomId: peerService.myId }));
      }
  }, [peerService?.myId, isHost]);

  // Host Logic: Handle Incoming Messages
  const handleHostMessage = useCallback((connId: string, msg: NetworkMessage) => {
    if (!isHost) return;

    const log = (message: string) => ({ id: Date.now().toString() + Math.random().toString(36).slice(2, 6), message, timestamp: Date.now() });
    const sendLater = (fn: () => void) => setTimeout(fn, 300);
    const sendError = (message: string) => sendLater(() => peerService?.send(connId, { type: 'ERROR', payload: { message } }));
    const welcome = (state: GameState, playerId: string, token: string, cards: Card[]) => sendLater(() => {
      peerService?.send(connId, { type: 'WELCOME', payload: { gameState: redactStateFor(state, playerId), playerId, token } });
      peerService?.send(connId, { type: 'UPDATE_HAND', payload: { cards } });
    });
    const name = String((msg as any).payload?.name || '').trim().slice(0, 24);
    // Token generated outside the state updater so a re-run of the updater can't diverge from what we send.
    const freshToken = makeToken();

    const addLobbyPlayer = (prev: GameState): GameState => {
      if (!name) { sendError('Please enter a name.'); return prev; }
      if (prev.players.find(p => p.name.toLowerCase() === name.toLowerCase())) {
        sendError(`Name "${name}" is already taken. Please choose a different name.`);
        return prev;
      }
      const newPlayer: Player = {
        id: connId, name, peerId: connId, isHost: false, isDead: false, hasBlackCat: false,
        cards: [], hasRevealedWitch: false, immune: false, isDisconnected: false
      };
      const newState: GameState = {
        ...prev,
        players: [...prev.players, newPlayer],
        playerTokens: { ...(prev.playerTokens || {}), [connId]: freshToken },
        logs: [...prev.logs, log(`${name} joined.`)]
      };
      welcome(newState, connId, freshToken, []);
      return newState;
    };

    switch (msg.type) {
      case 'JOIN': {
        setGameState(prev => {
          const already = prev.players.find(p => p.id === connId);
          if (already) {
            const token = prev.playerTokens?.[already.id] || freshToken;
            welcome(prev, already.id, token, already.cards);
            return prev.playerTokens?.[already.id] ? prev : { ...prev, playerTokens: { ...(prev.playerTokens || {}), [already.id]: token } };
          }
          if (prev.phase !== GamePhase.LOBBY) {
            // Never hand over a seat by name: a genuine rejoin carries the secret token (REJOIN).
            sendError('This game has already started. Reopen the game on the device (and browser) you joined with to rejoin.');
            return prev;
          }
          return addLobbyPlayer(prev);
        });
        break;
      }
      case 'REJOIN': {
        setGameState(prev => {
          const { playerId, token } = msg.payload;
          const existingPlayer = prev.players.find(p => p.id === playerId && !p.isGhost);
          if (existingPlayer) {
            const expected = prev.playerTokens?.[existingPlayer.id];
            if (!expected || !token || token !== expected) {
              sendError('Could not verify your seat. Rejoin from the device you joined with.');
              return prev;
            }
            const newState: GameState = {
              ...prev,
              players: prev.players.map(p => p.id === existingPlayer.id ? { ...p, peerId: connId, isDisconnected: false } : p),
              logs: [...prev.logs, log(`${existingPlayer.name} reconnected.`)]
            };
            welcome(newState, existingPlayer.id, expected, existingPlayer.cards);
            return newState;
          }
          if (prev.phase === GamePhase.LOBBY) return addLobbyPlayer(prev);
          sendError('This game has already started. You cannot join as a new player.');
          return prev;
        });
        break;
      }
      case 'LEAVE': {
        // Bound to the sender's connection: you can only remove yourself.
        setGameState(prev => {
          const leaver = prev.players.find(p => p.peerId === connId && !p.isGhost && !p.isHost);
          if (!leaver) return prev;
          if (prev.phase === GamePhase.LOBBY) {
            return { ...prev, players: prev.players.filter(p => p.id !== leaver.id), logs: [...prev.logs, log(`${leaver.name} left the game.`)] };
          }
          return {
            ...prev,
            players: prev.players.map(p => p.id === leaver.id ? { ...p, isDisconnected: true } : p),
            logs: [...prev.logs, log(`${leaver.name} left the game.`)]
          };
        });
        break;
      }
      case 'ACTION': {
        const { action, data } = msg.payload || ({} as any);
        setGameState(prev => {
          // Identity comes from the connection, never from the payload.
          const sender = prev.players.find(p => p.peerId === connId && !p.isGhost);
          if (!sender) return prev;
          if (action === 'PEEK_GHOST') {
            const card = peekGhostCard(prev, sender.id, data?.ghostId);
            if (card) sendLater(() => peerService?.send(connId, { type: 'PEEK_RESULT', payload: { ghostId: data.ghostId, card } }));
            return prev;
          }
          return processPlayerAction(prev, sender.id, action, data);
        });
        break;
      }
    }
  }, [isHost, peerService]);

  // Client Logic: Handle Incoming Messages
  const handleClientMessage = useCallback((connId: string, msg: NetworkMessage) => {
    if (isHost) return;
    // Only the host we connected to may push state to us.
    if (!hostIdRef.current || connId !== hostIdRef.current) return;

    switch (msg.type) {
      case 'WELCOME':
        setMyPlayerId(msg.payload.playerId);
        setGameState(msg.payload.gameState);
        setIsRejoining(false);
        setHostDisconnected(false);
        // Save session for future reconnection
        saveSession({
          playerId: msg.payload.playerId,
          playerName: playerName,
          roomId: connId,
          isHost: false,
          ...(msg.payload.token ? { token: msg.payload.token } : {})
        });
        break;
      case 'UPDATE_STATE':
        setGameState(msg.payload.gameState);
        touchSession();
        break;
      case 'PEEK_RESULT':
        setGhostPeekModal({ ghostId: msg.payload.ghostId, card: msg.payload.card });
        break;
      case 'UPDATE_HAND':
        setMyHand(msg.payload.cards);
        break;
      case 'ERROR':
        alert(msg.payload.message);
        break;
    }
  }, [isHost, playerName]);

  // Attach Listeners
  useEffect(() => {
    if (!peerService) return;
    peerService.onMessage((id, msg) => {
      if (isHost) handleHostMessage(id, msg);
      else handleClientMessage(id, msg);
    });

    // Handle player disconnections (host only)
    if (isHost) {
      peerService.onDisconnect((connId) => {
        setGameState(prev => {
          const player = prev.players.find(p => p.peerId === connId);
          if (!player) return prev;

          return {
            ...prev,
            players: prev.players.map(p =>
              p.peerId === connId ? { ...p, isDisconnected: true } : p
            ),
            logs: [...prev.logs, {
              id: Date.now().toString(),
              message: `${player.name} disconnected.`,
              timestamp: Date.now()
            }]
          };
        });
      });
    }
  }, [peerService, isHost, handleHostMessage, handleClientMessage]);

  // Save game state for host (for session recovery)
  useEffect(() => {
    if (isHost && gameState.phase !== GamePhase.LOBBY) {
      saveGameState(gameState);
    }
  }, [isHost, gameState]);

  // Send State Updates (Host Only): each player gets their own redacted view over their own connection.
  useEffect(() => {
    if (isHost && peerService && gameState.players.length > 0) {
      gameState.players.forEach(p => {
        if (p.isGhost) return;
        if (p.isHost || p.id === myPlayerId) { setMyHand(p.cards); return; }
        if (!p.peerId) return;
        peerService.send(p.peerId, { type: 'UPDATE_STATE', payload: { gameState: redactStateFor(gameState, p.id) } });
        peerService.send(p.peerId, { type: 'UPDATE_HAND', payload: { cards: p.cards } });
      });
    }
  }, [gameState, isHost, peerService, myPlayerId]);

  // --- HOST ACTIONS ---

  // Move player up or down in the player list (affects seating order)
  const movePlayer = (index: number, direction: 'up' | 'down') => {
    if (!isHost) return;
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= gameState.players.length) return;

    setGameState(prev => {
      const newPlayers = [...prev.players];
      [newPlayers[index], newPlayers[newIndex]] = [newPlayers[newIndex], newPlayers[index]];
      return { ...prev, players: newPlayers };
    });
  };

  // Helper to create a ghost entity for 2-3 player mode
  const createGhost = (name: string): Player => ({
    id: `ghost-${Math.random().toString(36).substring(2, 9)}`,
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
    if (gameState.players.length < MIN_PLAYERS) return;

    const isSmallGame = gameState.players.length <= 3;
    let allEntities = [...gameState.players];

    // For 2-3 player games, add ghosts to make 4 total entities
    if (gameState.players.length === 2) {
      // Fixed order: Player1 → Ghost1 → Player2 → Ghost2
      allEntities = [
        gameState.players[0],
        createGhost('Ghost 1'),
        gameState.players[1],
        createGhost('Ghost 2'),
      ];
    } else if (gameState.players.length === 3) {
      // Add 1 ghost after the last player
      allEntities = [
        ...gameState.players,
        createGhost('Ghost'),
      ];
    }

    // Distribute Cards
    const playersWithCards = distributeCards(allEntities);

    const startMessage = isSmallGame
      ? `Small Game Started (${gameState.players.length} players + ${allEntities.length - gameState.players.length} ghost${allEntities.length - gameState.players.length > 1 ? 's' : ''}). Cards distributed.`
      : "Game Started. Cards distributed.";

    setGameState(prev => ({
      ...prev,
      phase: GamePhase.SETUP,
      players: playersWithCards,
      isSmallGameMode: isSmallGame,
      fakeVotes: {}, // Reset fake votes for new game
      logs: [...prev.logs, { id: Date.now().toString(), message: startMessage, timestamp: Date.now() }]
    }));
  };

  // Phase transition wrappers - call pure functions from phaseTransitions.ts
  const advancePhase = () => {
    // Phase-guarded + debounced: a double click can never skip a phase.
    const now = Date.now();
    if (now - lastAdvanceRef.current < 800) return;
    lastAdvanceRef.current = now;
    const expected = gameState.phase;
    if (expected === GamePhase.CONSPIRACY &&
        !window.confirm('Finish the Conspiracy now? Anyone who has not picked gets a random card.')) return;
    setGameState(prev => advancePhaseLogic(prev, expected));
  };

  const resolveNight = (targetDies: boolean) => {
    setGameState(prev => resolveNightLogic(prev, targetDies));
  };

  const applyNightDamage = (selectedCardIds: string[]) => {
    setGameState(prev => applyNightDamageLogic(prev, selectedCardIds));
  };

  // Wrapper to apply action handler to game state
  const handlePlayerAction = (playerId: string, action: string, data: any) => {
    setGameState(prev => processPlayerAction(prev, playerId, action, data));
  };

  // --- CLIENT ACTIONS ---

  const joinGame = () => {
    if (!inputRoomId || !playerName || !peerService) return;
    const roomId = inputRoomId.toUpperCase();
    hostIdRef.current = roomId;
    peerService.connect(roomId, {});

    // Check if we have a session for this room - try REJOIN first for better reconnection
    const session = loadSession();
    const hasMatchingSession = session && session.roomId === roomId && session.playerName === playerName;

    setTimeout(() => {
      if (hasMatchingSession && session.playerId) {
        // Use REJOIN with stored playerId for reliable reconnection
        peerService.send(roomId, {
          type: 'REJOIN',
          payload: { name: playerName, playerId: session.playerId, token: session.token }
        });
      } else {
        // New join
        peerService.send(roomId, { type: 'JOIN', payload: { name: playerName } });
      }
    }, 1500); // Wait for connection
  };

  const leaveGame = () => {
    if (peerService && gameState.roomId && myPlayerId) {
      // Notify host of intentional leave
      if (!isHost) {
        peerService.send(gameState.roomId, {
          type: 'LEAVE',
          payload: { playerId: myPlayerId }
        });
      }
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

  const sendAction = (action: string, data: any) => {
    if (!peerService || !gameState.roomId) return;
    peerService.send(gameState.roomId, { type: 'ACTION', payload: { action, data } });

    // If I am host, process directly
    if (isHost) {
        handlePlayerAction(myPlayerId, action, data);
    }

    setSelectedPlayerId(null);
    setSelectedCardId(null);
  };


  // --- RENDER HELPERS ---

  const myPlayer = gameState.players.find(p => p.id === myPlayerId);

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
    const session = loadSession();
    if (session && peerService) {
      setHostDisconnected(false);
      hostIdRef.current = session.roomId;
      peerService.connect(session.roomId, {});
      setTimeout(() => {
        peerService.send(session.roomId, {
          type: 'REJOIN',
          payload: { name: session.playerName, playerId: session.playerId, token: session.token }
        });
      }, 1500);
    }
  };

  const createRoom = () => {
    setIsHost(true);
    setMyPlayerId(peerService?.myId || '');
    const hostName = playerName || 'Host';
    // Add host as player automatically
    const hostPlayer: Player = {
      id: peerService?.myId || '',
      name: hostName,
      peerId: peerService?.myId || '',
      isHost: true,
      isDead: false,
      hasBlackCat: false,
      cards: [],
      hasRevealedWitch: false,
      immune: false,
      isDisconnected: false
    };
    setGameState(prev => ({
      ...prev,
      players: [hostPlayer],
      playerTokens: {},
      roomId: peerService?.myId || ''
    }));
    // Save host session
    saveSession({
      playerId: peerService?.myId || '',
      playerName: hostName,
      roomId: peerService?.myId || '',
      isHost: true
    });
  };

  // --- VIEWS ---

  // Pre-game screens (no room yet): bare lobby ground, no candle band.
  const bare = (children: React.ReactNode) => (
    <CandleStage
      phase="lobby"
      hideCandle
      header={<RunningHead phase="lobby" title="Salem 1692" />}
    >
      {children}
    </CandleStage>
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
      />
    );
  }

  const phase = gameState.phase;
  const sp = stagePhase(phase);
  const header = (
    <RunningHead
      phase={sp}
      title={PHASE_TITLES[phase]}
      right={
        <span className="flex items-center gap-3">
          {gameState.roomId && (
            <span>{isHost ? 'Hosting' : 'Room'} <span className="oc-head__code">{gameState.roomId.toUpperCase()}</span></span>
          )}
          <HeadStatus myPlayer={myPlayer} isSmallGame={gameState.isSmallGameMode} onLeave={leaveGame} />
        </span>
      }
    />
  );
  // Secret night steps: everyone seals a choice; the host waits for all connected living players.
  const SEALED_STEPS: GamePhase[] = [GamePhase.NIGHT_INITIAL_WITCH, GamePhase.NIGHT_WITCH_VOTE, GamePhase.NIGHT_CONSTABLE];
  const waitingFor = SEALED_STEPS.includes(phase)
    ? gameState.players.filter(p => !p.isDead && !p.isGhost && !p.isDisconnected && !gameState.nightConfirmations.includes(p.id)).length
    : 0;
  const actions = isHost ? <HostControls phase={phase} advancePhase={advancePhase} waitingFor={waitingFor} /> : undefined;
  const stage = (children: React.ReactNode) => (
    <CandleStage phase={sp} progress={candleProgress(gameState.turnCounter)} header={header} actions={actions}>
      {children}
    </CandleStage>
  );

  if (phase === GamePhase.GAME_OVER) {
    return stage(<GameOver gameState={gameState} showConfetti={showConfetti} />);
  }

  if (phase === GamePhase.LOBBY) {
    return stage(<LobbyWait gameState={gameState} isHost={isHost} movePlayer={movePlayer} startGame={startGame} />);
  }

  // --- MAIN GAME VIEW ---
  // The host's screen shows only what the host-as-player may know (same view the phones get).
  const viewState = isHost ? redactStateFor(gameState, myPlayerId) : gameState;
  const screen: ScreenProps = {
    gameState: viewState, myPlayerId, myPlayer, myHand, isHost, isDarkMode, sendAction, advancePhase,
    selectedPlayerId, setSelectedPlayerId, selectedCardId, setSelectedCardId,
  };

  return stage(
    <>
      <LogStrip gameState={viewState} />
      <div className="flex-1 p-4 max-w-4xl mx-auto w-full">
        {phase === GamePhase.SETUP && <SetupNotice />}
        <Night {...screen} currentDisplayFact={currentDisplayFact} resolveNight={resolveNight} />
        {phase === GamePhase.CONSPIRACY && <Conspiracy {...screen} />}
        {phase === GamePhase.DAY && (
          <Day {...screen} ghostPeekModal={ghostPeekModal} setGhostPeekModal={setGhostPeekModal} />
        )}
        <NightDamageOverlay gameState={viewState} myPlayerId={myPlayerId} sendAction={sendAction} />
        <Hand {...screen} showMyHand={showMyHand} setShowMyHand={setShowMyHand} />
      </div>
    </>
  );
};

export default App;
