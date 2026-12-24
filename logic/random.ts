/**
 * Randomness for everything that decides or labels hidden information: the deal, card ids, the
 * ghost Witch's picks, random Conspiracy picks, tie-breaks, seat ids, tokens and room codes.
 *
 * Math.random is not used for any of these. It is a fast, non-cryptographic generator whose
 * internal state can be recovered from a few dozen outputs; card ids made with it were sent to
 * every phone, so a player could rebuild the shuffle and learn every hand.
 */

/** Every supported browser (and Node 19+) has crypto.getRandomValues, also on plain http. */
const fill = <T extends Uint8Array | Uint32Array>(a: T): T => {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (!c || typeof c.getRandomValues !== 'function') {
    // Never fall back to Math.random: that would quietly bring the predictable deal back.
    throw new Error('crypto.getRandomValues is not available: this browser cannot deal the cards safely.');
  }
  c.getRandomValues(a);
  return a;
};

/** Uniform integer in [0, n). Rejection sampling, so there is no modulo bias. */
export const randomInt = (n: number): number => {
  if (!Number.isInteger(n) || n <= 0) throw new Error(`randomInt: bad bound ${n}`);
  if (n === 1) return 0;
  const limit = Math.floor(0x100000000 / n) * n;
  const one = new Uint32Array(1);
  for (;;) {
    fill(one);
    if (one[0] < limit) return one[0] % n;
  }
};

/** A uniformly random element, or undefined for an empty array. */
export const pickRandom = <T,>(arr: readonly T[]): T | undefined =>
  arr.length === 0 ? undefined : arr[randomInt(arr.length)];

/** Fisher-Yates shuffle into a new array. */
export const secureShuffle = <T,>(array: readonly T[]): T[] => {
  const out = [...array];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Random opaque id (default 12 chars of [a-z0-9], about 62 bits). */
export const randomId = (length = 12, alphabet = ID_ALPHABET): string => {
  let s = '';
  for (let i = 0; i < length; i++) s += alphabet[randomInt(alphabet.length)];
  return s;
};

/**
 * Room-code alphabet: capitals and digits without the look-alikes 0/O, 1/I/L, so a code read
 * aloud in a dim room or copied from a phone across the table is not misread.
 */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 4;

/** A fresh 4-character room code from ROOM_CODE_ALPHABET. */
export const roomCode = (): string => randomId(ROOM_CODE_LENGTH, ROOM_CODE_ALPHABET);

/** Random hex string of `bytes` bytes (tokens, nonces). */
export const randomHex = (bytes = 16): string => {
  const b = fill(new Uint8Array(bytes));
  return Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
};
