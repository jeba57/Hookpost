import dns from 'node:dns/promises';
import net from 'node:net';
import { AppError } from './errors';

export class BlockedTargetError extends Error {}

function privateV4(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number);
  return (
    a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  );
}

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) return privateV4(ip);
  const v = ip.toLowerCase();
  if (v === '::1' || v === '::') return true;
  if (v.startsWith('::ffff:')) return privateV4(v.slice(7));
  return /^f[cd]/.test(v) || /^fe[89ab]/.test(v);
}

/** Syntax check only. Returns a parsed URL or throws a 400 AppError. */
export function validateTargetUrl(input: string): URL {
  let u: URL;
  try { u = new URL(input); } catch { throw new AppError(400, 'INVALID_TARGET_URL', 'Enter a full web address such as https://myshop.com/webhook'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new AppError(400, 'INVALID_TARGET_URL', 'Only http and https addresses are supported');
  if (u.username || u.password) throw new AppError(400, 'INVALID_TARGET_URL', 'Remove the username and password from the address');
  return u;
}

/** Blocks localhost and private ranges (including DNS names that resolve to them). */
export async function assertPublicTarget(u: URL, allowPrivate: boolean): Promise<void> {
  if (allowPrivate) return;
  const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new BlockedTargetError('Private and local addresses are not allowed');
  const addrs = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((a) => a.address);
  if (addrs.some(isPrivateIp)) throw new BlockedTargetError('Private and local addresses are not allowed');
}
