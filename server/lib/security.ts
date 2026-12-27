import { promisify } from 'node:util';
import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  type BinaryLike,
  type ScryptOptions,
} from 'node:crypto';

type ScryptAsync = (
  password: BinaryLike,
  salt: BinaryLike,
  keylen: number,
  options: ScryptOptions,
) => Promise<Buffer>;

const scrypt = promisify(scryptCallback) as unknown as ScryptAsync;

/**
 * OWASP-aligned scrypt parameters (N=2^16, r=8, p=1 → 64 MiB per hash).
 * Encoded as: scrypt$N$r$p$salt$hash (base64url).
 */
export const SCRYPT_PARAMS = {
  N: 65536,
  r: 8,
  p: 1,
  keylen: 64,
  maxmem: 256 * 1024 * 1024,
} as const;

const SALT_BYTES = 16;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const derived = await scrypt(password, salt, SCRYPT_PARAMS.keylen, {
    N: SCRYPT_PARAMS.N,
    r: SCRYPT_PARAMS.r,
    p: SCRYPT_PARAMS.p,
    maxmem: SCRYPT_PARAMS.maxmem,
  });
  return [
    'scrypt',
    SCRYPT_PARAMS.N,
    SCRYPT_PARAMS.r,
    SCRYPT_PARAMS.p,
    salt.toString('base64url'),
    derived.toString('base64url'),
  ].join('$');
}

export interface VerifyResult {
  valid: boolean;
  needsRehash: boolean;
}

export async function verifyPassword(password: string, stored: string): Promise<VerifyResult> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return { valid: false, needsRehash: false };
  }

  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const saltPart = parts[4];
  const hashPart = parts[5];

  if (
    !Number.isInteger(N) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    N < 1024 ||
    N > 1_048_576 ||
    r < 1 ||
    r > 32 ||
    p < 1 ||
    p > 16 ||
    !saltPart ||
    !hashPart
  ) {
    return { valid: false, needsRehash: false };
  }

  let salt: Buffer;
  let expected: Buffer;
  try {
    salt = Buffer.from(saltPart, 'base64url');
    expected = Buffer.from(hashPart, 'base64url');
  } catch {
    return { valid: false, needsRehash: false };
  }

  if (salt.length < 8 || expected.length < 16) {
    return { valid: false, needsRehash: false };
  }

  const derived = await scrypt(password, salt, expected.length, {
    N,
    r,
    p,
    maxmem: Math.max(SCRYPT_PARAMS.maxmem, 256 * N * r + 1024 * 1024),
  });

  const valid = derived.length === expected.length && timingSafeEqual(derived, expected);
  const needsRehash =
    valid &&
    (N !== SCRYPT_PARAMS.N ||
      r !== SCRYPT_PARAMS.r ||
      p !== SCRYPT_PARAMS.p ||
      expected.length !== SCRYPT_PARAMS.keylen);

  return { valid, needsRehash };
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
