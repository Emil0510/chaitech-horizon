import { networkInterfaces } from 'node:os';
import { createGameServer } from './app';
import { loadConfig } from './config';
import { FakeNet } from './fakeNet';
import { log } from './log';

const config = loadConfig();
const server = createGameServer(config);

server
  .listen()
  .then((port) => {
    log.info(
      `Chaitech Horizon server on :${port} (tracks: ${server.tracks
        .list()
        .map((t) => t.id)
        .join(', ')})`,
    );
    const lan = Object.values(networkInterfaces())
      .flat()
      .filter((a) => a && a.family === 'IPv4' && !a.internal)
      .map((a) => a!.address);
    if (lan.length) log.info(`LAN: other players open http://${lan[0]}:5173 (client), socket on :${port}`);
    log.info(new FakeNet(config.fakeNet).describe());
  })
  .catch((e: NodeJS.ErrnoException) => {
    log.error(e.code === 'EADDRINUSE' ? `port ${config.port} is already in use` : e);
    process.exit(1);
  });

const shutdown = () => {
  log.info('shutting down');
  server.close().finally(() => process.exit(0));
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
