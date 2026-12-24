/**
 * Padded wire payloads (traffic-size secrecy).
 *
 * A message's size can be seen by anyone near the table's Wi-Fi, even without the password. The
 * game payloads differ by role ("WITCH" is a shorter word than "NOT_A_WITCH"; a Witch's view
 * carries the coven's votes), so sent as-is their sizes would tell who is who. Instead each of
 * these messages carries its payload as one JSON string padded with trailing spaces to a size
 * that never depends on the recipient's role:
 *  - host -> phone: every phone gets the same padded size for the same state (logic/broadcast.ts)
 *  - phone -> host: every ACTION is padded to the same bucket, whichever role sent it
 * JSON.parse ignores the trailing spaces. PeerJS's default (binary) serialisation sends a string
 * as its UTF-8 bytes plus a header that depends only on the length, so equal byte lengths give
 * equal frames.
 */

/** Wire messages: the payload is a padded JSON string. */
export const WIRE_TYPES = new Set(['WELCOME', 'UPDATE_STATE', 'UPDATE_HAND', 'PEEK_RESULT', 'ACTION']);

/** Size steps for padded payloads (bytes). */
export const STATE_BUCKET = 1024;
export const SMALL_BUCKET = 256;

const encoder = new TextEncoder();
export const byteLength = (s: string) => encoder.encode(s).length;

/** The smallest multiple of `bucket` that holds `n` bytes (always at least one bucket). */
export const bucketUp = (n: number, bucket: number) => Math.max(bucket, Math.ceil(n / bucket) * bucket);

/** JSON of `payload`, padded with spaces to exactly `size` bytes (or to the next bucket if larger). */
export function padJson(payload: unknown, size: number, bucket = SMALL_BUCKET): string {
  const json = JSON.stringify(payload);
  const n = byteLength(json);
  const target = n <= size ? size : bucketUp(n, bucket);
  return json + ' '.repeat(target - n);
}

/** Wrap a message for the wire. Messages outside WIRE_TYPES pass through unchanged. */
export function seal<M extends { type: string; payload?: unknown }>(msg: M, size: number): { type: M['type']; payload: { wire: string } } | M {
  if (!WIRE_TYPES.has(msg.type)) return msg;
  return { type: msg.type, payload: { wire: padJson(msg.payload ?? {}, size) } };
}

/** Wrap an ACTION (phone -> host): one bucket for every role's tap. */
export const sealAction = (action: string, data: unknown) =>
  seal({ type: 'ACTION', payload: { action, data } }, SMALL_BUCKET);

/**
 * Undo seal() on a received message. Anything malformed comes back with an empty payload (the
 * handlers already ignore payloads they cannot use).
 */
export function unseal(raw: any): any {
  if (!raw || typeof raw !== 'object' || typeof raw.type !== 'string') return raw;
  const wire = raw.payload && typeof raw.payload === 'object' ? raw.payload.wire : undefined;
  if (typeof wire !== 'string') return raw;
  try {
    const payload = JSON.parse(wire);
    return { type: raw.type, payload: payload && typeof payload === 'object' ? payload : {} };
  } catch {
    return { type: raw.type, payload: {} };
  }
}
