import { hmacHex, safeEqual } from './crypto';

export type Headers = Record<string, string | string[] | undefined>;
const one = (h: Headers, k: string) => { const v = h[k]; return Array.isArray(v) ? v[0] : v; };
const jsonField = (raw: Buffer, field: string): string | undefined => {
  try { const v = JSON.parse(raw.toString('utf8'))?.[field]; return typeof v === 'string' ? v : undefined; } catch { return undefined; }
};
const hexSig = (raw: Buffer, sig: string | undefined, secret: string) => {
  if (!sig) return false;
  const s = sig.startsWith('sha256=') ? sig.slice(7) : sig;
  return safeEqual(s.toLowerCase(), hmacHex(secret, raw));
};

export interface Provider {
  verify(raw: Buffer, h: Headers, secret: string): boolean;
  externalId(h: Headers): string | undefined;
  eventType(h: Headers, raw: Buffer): string | undefined;
}

/** One small object per provider. Confirm header names against each provider's current docs. */
export const providers: Record<string, Provider> = {
  RAZORPAY: {
    verify: (raw, h, s) => hexSig(raw, one(h, 'x-razorpay-signature'), s),
    externalId: (h) => one(h, 'x-razorpay-event-id'),
    eventType: (_h, raw) => jsonField(raw, 'event'),
  },
  GITHUB: {
    verify: (raw, h, s) => hexSig(raw, one(h, 'x-hub-signature-256'), s),
    externalId: (h) => one(h, 'x-github-delivery'),
    eventType: (h) => one(h, 'x-github-event'),
  },
  OTHER: {
    verify: (raw, h, s) => hexSig(raw, one(h, 'x-signature'), s),
    externalId: (h) => one(h, 'x-event-id'),
    eventType: (_h, raw) => jsonField(raw, 'event') ?? jsonField(raw, 'type'),
  },
};

const DROP = new Set(['authorization', 'cookie', 'set-cookie', 'proxy-authorization']);
/** Remove credentials before storing headers. */
export function sanitizeHeaders(h: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) if (v !== undefined && !DROP.has(k.toLowerCase())) out[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : v;
  return out;
}
