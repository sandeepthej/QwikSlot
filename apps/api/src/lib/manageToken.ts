import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** Generates a human-friendly booking code such as `SS-8F3K2Q`. */
export function generateBookingCode(): string {
  const bytes = randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += CODE_ALPHABET[bytes[i]! % CODE_ALPHABET.length];
  }
  return `SS-${suffix}`;
}

/** Creates an HMAC-signed opaque manage token bound to a booking code. */
export function createManageToken(bookingCode: string, secret: string): string {
  const nonce = randomBytes(12).toString('base64url');
  const sig = createHmac('sha256', secret).update(`${bookingCode}.${nonce}`).digest('base64url');
  return `${nonce}.${sig}`;
}

/** Computes SHA-256 hash of the token for database storage (never store raw tokens). */
export function hashManageToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Verifies token signature + stored hash in constant time. */
export function verifyManageToken(
  bookingCode: string,
  token: string,
  storedHash: string,
  secret: string,
): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [nonce, providedSig] = parts;
  if (!nonce || !providedSig) return false;

  const expectedSig = createHmac('sha256', secret)
    .update(`${bookingCode}.${nonce}`)
    .digest('base64url');

  const sigBufA = Buffer.from(providedSig);
  const sigBufB = Buffer.from(expectedSig);
  if (sigBufA.length !== sigBufB.length || !timingSafeEqual(sigBufA, sigBufB)) {
    return false;
  }

  const hashBufA = Buffer.from(hashManageToken(token));
  const hashBufB = Buffer.from(storedHash);
  if (hashBufA.length !== hashBufB.length) return false;
  return timingSafeEqual(hashBufA, hashBufB);
}

