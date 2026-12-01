import crypto from 'node:crypto';
import { env } from './env';

export const sha256 = (d: string | Buffer) => crypto.createHash('sha256').update(d).digest('hex');
export const hmacHex = (secret: string, data: string | Buffer) =>
  crypto.createHmac('sha256', secret).update(data).digest('hex');

/** Constant-time string comparison. Different lengths return false without leaking timing. */
export function safeEqual(a: string, b: string): boolean {
  const A = Buffer.from(a, 'utf8');
  const B = Buffer.from(b, 'utf8');
  return A.length === B.length && crypto.timingSafeEqual(A, B);
}

export const token = (prefix: string, bytes = 12) => `${prefix}${crypto.randomBytes(bytes).toString('base64url')}`;

function key(): Buffer {
  const k = Buffer.from(env.ENCRYPTION_KEY, 'base64');
  if (k.length !== 32) throw new Error('ENCRYPTION_KEY must be 32 bytes, base64 encoded');
  return k;
}

/** AES-256-GCM. Format: v1.<iv>.<tag>.<ciphertext>. The v1 prefix is the key version, for rotation. */
export function encrypt(plain: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), enc.toString('base64')].join('.');
}

export function decrypt(blob: string): string {
  const [v, iv, tag, enc] = blob.split('.');
  if (v !== 'v1') throw new Error('Unknown secret format');
  const d = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8');
}

/** Signature sent to the user's server: v1=hex(HMAC(secret, `${timestamp}.${body}`)) */
export const signOutgoing = (secret: string, timestamp: string, body: string) =>
  'v1=' + hmacHex(secret, `${timestamp}.${body}`);
