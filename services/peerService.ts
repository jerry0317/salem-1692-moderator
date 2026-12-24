import { NetworkMessage, WireMessage } from '../types';
import { unseal } from '../logic/wire';
import { randomId, roomCode } from '../logic/random';

// Define Peer interface locally since we use CDN
declare const Peer: any;

/** How long a connection may take to open before connect() gives up. */
export const CONNECT_TIMEOUT_MS = 10000;
/** A reloaded host keeps its room code: retry the same id this long while the server frees it. */
const KEEP_ID_RETRY_MS = [1000, 2000, 3000, 4000, 5000, 5000, 5000, 5000];

export type PeerProblem =
  /** The room code has no host on the signalling server. */
  | { type: 'peer-unavailable'; peer: string }
  /** The signalling server cannot be reached (offline, blocked, server down). */
  | { type: 'network'; message: string }
  /** Anything else PeerJS reports (incompatible browser, ...). */
  | { type: 'other'; message: string };

/** Pull the peer id out of PeerJS's "Could not connect to peer ABCD" message. */
export const peerFromUnavailable = (message: unknown): string => {
  const m = /peer\s+(\S+)$/i.exec(String(message ?? '').trim());
  return m ? m[1] : '';
};

/** Map a PeerJS error to what the app shows. */
export const classifyPeerError = (err: any): PeerProblem => {
  const type = String(err?.type ?? '');
  if (type === 'peer-unavailable') return { type: 'peer-unavailable', peer: peerFromUnavailable(err?.message) };
  if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed' || type === 'disconnected') {
    return { type: 'network', message: String(err?.message ?? type) };
  }
  return { type: 'other', message: String(err?.message ?? type) };
};

/** A long random PeerJS id for a returning player's phone: nobody ever needs to type it. */
export const clientPeerId = (): string => `p${randomId(15)}`;

export class PeerService {
  private peer: any;
  private destroyed = false;
  private connections: Map<string, any> = new Map();
  private pending: Map<string, { resolve: () => void; reject: (e: Error) => void }> = new Map();
  private onMessageCallback: ((connId: string, data: NetworkMessage) => void) | null = null;
  private onDisconnectCallback: ((connId: string) => void) | null = null;
  private onOpenCallback: ((id: string) => void) | null = null;
  private onHostDisconnectCallback: (() => void) | null = null;
  private onConnectionOpenCallback: ((connId: string) => void) | null = null;
  private onProblemCallback: ((p: PeerProblem) => void) | null = null;
  private onIdChangedCallback: ((newId: string, oldId: string) => void) | null = null;
  public myId: string = '';

  /**
   * @param customPeerId the id to register (a host's saved room code, or a returning player's
   *   random id). Without one, a fresh 4-character room code is used, so this phone can open a room.
   * @param keepId true for a reloaded host: if the server still holds the id, retry it for a while
   *   instead of switching codes at once (the players' phones only know the old code).
   */
  constructor(customPeerId?: string, keepId = false) {
    this.initializePeer(customPeerId || roomCode(), keepId ? 0 : -1, customPeerId);
  }

  private initializePeer(peerId: string, keepAttempt: number, wantedId?: string) {
    if (this.destroyed) return;
    try { this.peer?.destroy(); } catch { /* old peer already gone */ }
    const peer = new Peer(peerId, { debug: 1 });
    this.peer = peer;

    peer.on('open', (id: string) => {
      if (peer !== this.peer) return;
      const old = this.myId || wantedId || '';
      this.myId = id;
      if (old && old !== id && wantedId && this.onIdChangedCallback) this.onIdChangedCallback(id, wantedId);
      if (this.onOpenCallback) this.onOpenCallback(id);
    });

    peer.on('connection', (conn: any) => {
      if (peer !== this.peer) return;
      this.setupConnection(conn);
    });

    peer.on('error', (err: any) => {
      if (peer !== this.peer) return;
      console.error('Peer error:', err);
      if (err?.type === 'unavailable-id') {
        if (keepAttempt >= 0 && keepAttempt < KEEP_ID_RETRY_MS.length) {
          // The server still remembers our previous page (quick reload): wait and claim it again.
          setTimeout(() => this.initializePeer(peerId, keepAttempt + 1, wantedId), KEEP_ID_RETRY_MS[keepAttempt]);
        } else {
          // Taken for good (or a random collision): a new 4-character room code.
          this.initializePeer(roomCode(), -1, wantedId);
        }
        return;
      }
      const problem = classifyPeerError(err);
      if (problem.type === 'peer-unavailable') {
        for (const [id, p] of this.pending) {
          if (!problem.peer || problem.peer === id) { this.pending.delete(id); p.reject(new Error('peer-unavailable')); }
        }
      }
      if (this.onProblemCallback) this.onProblemCallback(problem);
    });

    peer.on('disconnected', () => {
      if (peer !== this.peer || this.destroyed) return;
      console.log('Peer disconnected from server, attempting reconnect...');
      try { peer.reconnect(); } catch { /* destroyed meanwhile */ }
    });
  }

  /**
   * Open a data connection to `peerId`. Resolves once it is open (messages can be sent), rejects
   * on 'peer-unavailable', on an error or close before opening, or after CONNECT_TIMEOUT_MS.
   */
  connect(peerId: string, metadata: any = {}): Promise<void> {
    const previous = this.pending.get(peerId);
    if (previous) { this.pending.delete(peerId); previous.reject(new Error('superseded')); }
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (this.pending.get(peerId)?.resolve === wrapped.resolve) this.pending.delete(peerId);
        if (err) reject(err); else resolve();
      };
      const wrapped = { resolve: () => done(), reject: (e: Error) => done(e) };
      const timer = setTimeout(() => done(new Error('timeout')), CONNECT_TIMEOUT_MS);
      this.pending.set(peerId, wrapped);
      let conn: any;
      try {
        conn = this.peer.connect(peerId, { metadata, reliable: true });
      } catch (e) {
        done(e instanceof Error ? e : new Error(String(e)));
        return;
      }
      if (!conn) { done(new Error('no-connection')); return; }
      this.setupConnection(conn, true, wrapped);
    });
  }

  private setupConnection(conn: any, isHostConnection: boolean = false, waiter?: { resolve: () => void; reject: (e: Error) => void }) {
    conn.on('open', () => {
      console.log('Connected to: ' + conn.peer);
      const old = this.connections.get(conn.peer);
      this.connections.set(conn.peer, conn);
      // One live connection per peer id: the newest wins, the old one is closed (its late
      // 'close' is ignored below because it is no longer the current one).
      if (old && old !== conn) { try { old.close(); } catch { /* already closed */ } }
      if (!isHostConnection && this.onConnectionOpenCallback) this.onConnectionOpenCallback(conn.peer);
      waiter?.resolve();
    });

    conn.on('data', (data: unknown) => {
      // Only the current connection for that peer id may speak for it.
      if (this.connections.get(conn.peer) !== conn) return;
      // Padded payloads (logic/wire.ts) are opened here, so handlers see plain messages.
      if (this.onMessageCallback) this.onMessageCallback(conn.peer, unseal(data) as NetworkMessage);
    });

    conn.on('close', () => {
      console.log('Connection closed: ' + conn.peer);
      waiter?.reject(new Error('closed'));
      // A late close from an older connection must not tear down a newer one for the same peer.
      if (this.connections.get(conn.peer) !== conn) return;
      this.connections.delete(conn.peer);
      if (this.onDisconnectCallback) this.onDisconnectCallback(conn.peer);
      if (isHostConnection && this.onHostDisconnectCallback) this.onHostDisconnectCallback();
    });

    conn.on('error', (err: any) => {
      console.error('Connection error with ' + conn.peer + ':', err);
      waiter?.reject(new Error('connection-error'));
    });
  }

  send(peerId: string, data: NetworkMessage | WireMessage): boolean {
    const conn = this.connections.get(peerId);
    if (conn && conn.open) {
      conn.send(data);
      return true;
    }
    return false;
  }

  /** Close our connection to `peerId`, if any, without reporting it as a disconnect. */
  drop(peerId: string) {
    const conn = this.connections.get(peerId);
    if (!conn) return;
    this.connections.delete(peerId);
    try { conn.close(); } catch { /* already closed */ }
  }

  onMessage(callback: (connId: string, data: NetworkMessage) => void) {
    this.onMessageCallback = callback;
  }

  onDisconnect(callback: (connId: string) => void) {
    this.onDisconnectCallback = callback;
  }

  /** Host: a phone just opened a connection to us (it has not proved who it is yet). */
  onConnectionOpen(callback: (connId: string) => void) {
    this.onConnectionOpenCallback = callback;
  }

  /** Signalling or connection problems the player should hear about. */
  onProblem(callback: (p: PeerProblem) => void) {
    this.onProblemCallback = callback;
  }

  /** The id we wanted was taken for good and we registered a different one. */
  onIdChanged(callback: (newId: string, oldId: string) => void) {
    this.onIdChangedCallback = callback;
  }

  onOpen(callback: (id: string) => void) {
    this.onOpenCallback = callback;
    // If already open, call immediately
    if (this.myId) {
      callback(this.myId);
    }
  }

  onHostDisconnect(callback: () => void) {
    this.onHostDisconnectCallback = callback;
  }

  destroy() {
    this.destroyed = true;
    for (const p of this.pending.values()) p.reject(new Error('destroyed'));
    this.pending.clear();
    try { this.peer?.destroy(); } catch { /* already destroyed */ }
  }
}
