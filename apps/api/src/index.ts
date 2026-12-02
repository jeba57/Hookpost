import http from 'node:http';
import { env } from '@hookpost/shared';
import { createApp } from './app';
import { attachSockets } from './sockets';

const server = http.createServer(createApp());
const realtime = attachSockets(server);
server.listen(env.PORT, () => console.log(`HookPost API listening on :${env.PORT} (REST and Socket.io)`));
process.on('SIGTERM', async () => { await realtime.close(); server.close(() => process.exit(0)); });