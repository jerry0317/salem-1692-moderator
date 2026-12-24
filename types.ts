export enum CardType {
  NOT_A_WITCH = 'NOT_A_WITCH',
  WITCH = 'WITCH',
  CONSTABLE = 'CONSTABLE',
}

export interface Card {
  id: string;
  type: CardType;
  isRevealed: boolean;
}

export interface Player {
  id: string;
  name: string;
  peerId: string;
  isHost: boolean;
  isDead: boolean;
  hasBlackCat: boolean;
  cards: Card[];
  hasRevealedWitch: boolean; // True if they have ever held a witch card
  immune: boolean; // Immune from night kill (confession)
  isDisconnected?: boolean; // True if player has disconnected but may rejoin
  isGhost?: boolean; // True for ghost entities in 2-3 player mode
  /** How this player died, recorded at elimination (Game Over reads this, never log text). */
  deathCause?: DeathCause;
}

/** trial = a card turned by an accusation (R5); night = the witches' kill or a 2-3p frame (R7.7, R12.7); confession = confessed their last card or a Witch (R7.6). */
export type DeathCause = 'trial' | 'night' | 'confession';

export enum GamePhase {
  LOBBY = 'LOBBY',
  SETUP = 'SETUP',
  NIGHT_INITIAL_WITCH = 'NIGHT_INITIAL_WITCH', // First night: Place black cat
  DAY = 'DAY',
  CONSPIRACY = 'CONSPIRACY',  // Each player selects a card from left neighbor
  NIGHT_WITCH_VOTE = 'NIGHT_WITCH_VOTE',
  NIGHT_CONSTABLE = 'NIGHT_CONSTABLE',
  NIGHT_CONFESSION = 'NIGHT_CONFESSION',
  NIGHT_RESOLUTION = 'NIGHT_RESOLUTION',  // After confessions end, show who was targeted
  GAME_OVER = 'GAME_OVER',
}

export interface ConspiracySelection {
  playerId: string;
  selectedCardId: string;
}

export interface LogEntry {
  id: string;
  message: string;
  timestamp: number;
}

export interface WitchVote {
  voterId: string;
  witchName: string;
  targetId: string;
  targetName: string;
}

export interface PendingAccusation {
  accuserId: string;
  accuserName: string;
  targetId: string;
  targetName: string;
  accepted: boolean;  // Target has accepted the accusation
}

// For 2-3 player mode: track card selection during night damage
export interface NightDamageSelection {
  targetId: string;     // Entity being damaged
  chooserId: string;    // Left neighbor who chooses which cards to reveal
  pendingReveal: boolean; // True when waiting for card selection
}

export interface GameState {
  roomId: string;
  phase: GamePhase;
  players: Player[];
  logs: LogEntry[];
  nightKillTargetId: string | null;
  constableGuardId: string | null;
  turnCounter: number;
  witchVotes: WitchVote[];  // Track individual witch votes
  pendingAccusation: PendingAccusation | null;  // Track active accusation
  conspiracySelections: ConspiracySelection[];  // Track card selections during conspiracy
  nightConfirmations: string[];  // Track player IDs who have confirmed during night phase
  fakeVotes: Record<string, number>;  // Track fake votes for fun stats (playerId -> vote count)
  isSmallGameMode?: boolean;  // True for 2-3 player games with ghosts
  nightDamageSelection?: NightDamageSelection | null;  // For 2-3 player partial night damage
  winner?: 'TOWN_WIN' | 'WITCH_WIN' | null;  // Set when phase becomes GAME_OVER
  losers?: string[];  // Player ids who lose despite being on the winning team (last converted Townsperson, R10.2)
  playerTokens?: Record<string, string>;  // HOST ONLY: per-player rejoin secret. Never sent to clients.
  /** HOST ONLY: offline seats the host reopened; the next mid-game JOIN with that seat's name takes it. Never sent to clients. */
  reopenedSeats?: string[];
  /**
   * Public count of accepted taps in secret steps (night choices, seals, Conspiracy picks). Every
   * phone's view carries it, so every accepted tap changes every view the same way: no phone's
   * traffic shows whose tap it was or which role made it (logic/broadcast.ts).
   */
  stepTick?: number;
  /** HOST ONLY: each player's decoy pick in the current step, so a re-seal replaces it. Never sent. */
  fakeSeals?: Record<string, { step: string; targetId: string | null }>;
}

export type Winner = 'TOWN_WIN' | 'WITCH_WIN';

// Network Payloads (see logic/session.ts for the seat handshake)
export type NetworkMessage =
  | { type: 'JOIN'; payload: { name: string } }
  | { type: 'REJOIN_HELLO'; payload: { playerId: string; nonce: string } }
  | { type: 'REJOIN_CHALLENGE'; payload: { nonce: string; proof: string } }
  | { type: 'REJOIN'; payload: { playerId: string; proof: string } }
  | { type: 'WELCOME'; payload: { gameState: GameState; playerId: string; token?: string } }
  /** Private answer to a ghost look: the card's type only, never its id. */
  | { type: 'PEEK_RESULT'; payload: { ghostId: string; type: CardType } }
  | { type: 'UPDATE_STATE'; payload: { gameState: GameState } }
  | { type: 'UPDATE_HAND'; payload: { cards: Card[] } }
  | { type: 'ACTION'; payload: { action: string; data: any } }
  | { type: 'LEAVE'; payload: { playerId?: string } }
  | { type: 'ERROR'; payload: { message: string; code?: string } }
  /** Heartbeat (host -> phone, phone -> host). Empty, on a fixed timer for everyone. */
  | { type: 'PING'; payload?: undefined }
  | { type: 'PONG'; payload?: undefined };

/** A message whose payload travels as one padded JSON string (logic/wire.ts). */
export type WireMessage = { type: 'WELCOME' | 'UPDATE_STATE' | 'UPDATE_HAND' | 'PEEK_RESULT' | 'ACTION'; payload: { wire: string } };

export const MIN_PLAYERS = 2;
/** The deal table (R2.2) covers 4-12 seats; 2-3 players are topped up with ghosts. */
export const MAX_PLAYERS = 12;
