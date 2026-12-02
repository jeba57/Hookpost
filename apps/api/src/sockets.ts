import type http from 'node:http';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { UPDATES_CHANNEL, env, makeRedis } from '@hookpost/shared';

/**
 * Live updates. Everything flows through one Redis channel, so it works with several API instances:
 *   worker or API  ->  Redis "hookpost:updates"  ->  every API instance  ->  that user's sockets
 * Each user joins a private room "user:<id>", so nobody receives another user's events.
 */
export function attachSockets(server: http.Server) {
  const io = new Server(server, { cors: { origin: env.WEB_ORIGIN, credentials: true } });

  io.use((socket, next) => {
    const h = socket.handshake;
    const fromAuth = typeof h.auth?.token === 'string' ? h.auth.token : undefined;
    const cookie = /(?:^|;\s*)hp_session=([^;]+)/.exec(h.headers.cookie ?? '')?.[1];
    const t = fromAuth ?? (cookie ? decodeURIComponent(cookie) : undefined);
    if (!t) return next(new Error('UNAUTHENTICATED'));
    try {
      socket.data.userId = (jwt.verify(t, env.JWT_SECRET) as { sub: string }).sub;
      next();
    } catch {
      next(new Error('UNAUTHENTICATED'));
    }
  });
  io.on('connection', (socket) => { void socket.join(`user:${socket.data.userId}`); });

  const sub = makeRedis();
  void sub.subscribe(UPDATES_CHANNEL);
  sub.on('message', (_channel, raw) => {
    let m: any;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m?.userId || !m?.eventId) return;
    const room = io.to(`user:${m.userId}`);
    if (m.kind === 'created') {
      room.emit('event:created', { eventId: m.eventId, endpointId: m.endpointId, eventType: m.eventType ?? null, status: 'RECEIVED', receivedAt: m.receivedAt });
      room.emit('stats:updated', {});
      return;
    }
    room.emit('event:updated', { eventId: m.eventId, endpointId: m.endpointId, status: m.status, attemptNo: m.attemptNo, nextRetryAt: m.nextRetryAt ?? null });
    if (m.status === 'DELIVERED' || m.status === 'FAILED') room.emit('stats:updated', {});
  });

  return { io, close: async () => { sub.disconnect(); await io.close(); } };
}