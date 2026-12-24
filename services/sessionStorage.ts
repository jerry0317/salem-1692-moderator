import { GameState } from '../types';
import { randomId } from '../logic/random';

const STORAGE_KEY = 'salem1692_session';

interface SessionData {
  playerId: string;        // Seat id (players[].id). For the host, also the room code it opened.
  playerName: string;
  roomId: string;          // Room they were in
  isHost: boolean;
  gameState?: GameState;   // Only stored for host
  token?: string;          // Secret seat token issued by the host in WELCOME (clients)
  timestamp: number;       // When session was last updated
}

const SESSION_EXPIRY_MS = 12 * 60 * 60 * 1000; // 12 hours (refreshed on every state update)

/** Placeholder seat id until the host assigns one (a client's real seat id comes in WELCOME). */
function generatePlayerId(): string {
  return `s${randomId(11)}`;
}

/**
 * Save session data to localStorage
 */
export function saveSession(data: Partial<SessionData>): void {
  try {
    const existing = loadSession();
    const updated: SessionData = {
      playerId: data.playerId || existing?.playerId || generatePlayerId(),
      playerName: data.playerName ?? existing?.playerName ?? '',
      roomId: data.roomId ?? existing?.roomId ?? '',
      isHost: data.isHost ?? existing?.isHost ?? false,
      gameState: data.gameState ?? existing?.gameState,
      token: data.token ?? existing?.token,
      timestamp: Date.now(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to save session:', e);
  }
}

/**
 * Load session data from localStorage
 * Returns null if no session exists or session is expired
 */
export function loadSession(): SessionData | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return null;

    const session: SessionData = JSON.parse(stored);

    // Check if session is expired
    if (Date.now() - session.timestamp > SESSION_EXPIRY_MS) {
      clearSession();
      return null;
    }

    return session;
  } catch (e) {
    console.error('Failed to load session:', e);
    return null;
  }
}

/**
 * Clear session from localStorage (for disconnect/quit)
 */
export function clearSession(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) {
    console.error('Failed to clear session:', e);
  }
}

/**
 * Update just the game state (for host)
 */
export function saveGameState(gameState: GameState): void {
  saveSession({ gameState });
}

/**
 * Refresh the session timestamp (clients call this on each state update so long games don't expire).
 */
export function touchSession(): void {
  if (loadSession()) saveSession({});
}
