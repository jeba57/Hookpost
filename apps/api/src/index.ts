import { env } from '@hookpost/shared';
import { createApp } from './app';

const server = createApp().listen(env.PORT, () => console.log(`HookPost API listening on :${env.PORT}`));
process.on('SIGTERM', () => server.close(() => process.exit(0)));
