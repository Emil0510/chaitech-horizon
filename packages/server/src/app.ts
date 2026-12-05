// Wires Socket.IO events to the RoomManager. `createGameServer` is used by index.ts, tests and the load test.

import {
  EV,
  PROTOCOL_VERSION,
  SNAPSHOT_RATE,
  TICK_RATE,
  type Ack,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@chaitech/shared';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server, type Socket } from 'socket.io';
import type { ServerConfig } from './config';
import { FakeNet } from './fakeNet';
import { GameLoop } from './GameLoop';
import { log } from './log';
import type { PlayerConn } from './Room';
import { RoomManager } from './RoomManager';
import { TrackRegistry } from './tracks';

type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;
type AnyFn = (...args: unknown[]) => void;

const PRIVATE_HOST =
  /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[a-z0-9-]+\.local)$/i;

/** CORS: localhost + LAN (private IP ranges) by default; CORS_ORIGIN='*' allows everything. */
export function isAllowedOrigin(origin: string | undefined, setting: string | undefined): boolean {
  if (!origin) return true; // non-browser clients
  if (setting === '*') return true;
  if (setting)
    return setting
      .split(',')
      .map((s) => s.trim())
      .includes(origin);
  try {
    return PRIVATE_HOST.test(new URL(origin).hostname);
  } catch {
    return false;
  }
}

export interface GameServer {
  http: HttpServer;
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  rooms: RoomManager;
  loop: GameLoop;
  tracks: TrackRegistry;
  /** Resolves with the actual port (useful with port 0). */
  listen(): Promise<number>;
  close(): Promise<void>;
}

export function createGameServer(config: ServerConfig): GameServer {
  const tracks = new TrackRegistry(config.tracksDir);
  const rooms = new RoomManager(tracks);
  const net = new FakeNet(config.fakeNet);
  const loop = new GameLoop(() => rooms.stepAll());

  const http = createServer((_req, res) => {
    // Tiny health endpoint; the game itself is served by Vite (client).
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.rooms.size, players: rooms.playerCount }));
  });

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(http, {
    cors: {
      origin: (origin, cb) => cb(null, isAllowedOrigin(origin, config.corsOrigin)),
    },
  });

  io.on('connection', (socket: GameSocket) => {
    const conn: PlayerConn = {
      emit: (ev, payload, lossy) => net.emit(socket as never, ev, payload, lossy),
    };
    const ackOf = (args: unknown[]): AnyFn => {
      const last = args[args.length - 1];
      return typeof last === 'function' ? (last as AnyFn) : () => {};
    };
    /** Register a handler through the fake-net wrapper; never let a bad payload crash the server. */
    const on = (ev: string, fn: (...args: unknown[]) => void, lossy = false) => {
      const safe: AnyFn = (...args) => {
        try {
          fn(...args);
        } catch (e) {
          log.error(`handler ${ev} failed`, e);
          ackOf(args)({ ok: false, error: 'BAD_REQUEST', message: 'Bad request' } satisfies Ack);
        }
      };
      (socket as unknown as { on: (e: string, f: AnyFn) => void }).on(ev, net.incoming(socket, safe, lossy));
    };
    const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as never) : {});
    const roomAction = (args: unknown[], action: (room: NonNullable<ReturnType<RoomManager['roomOf']>>) => Ack) => {
      const room = rooms.roomOf(socket.id);
      ackOf(args)(room ? action(room) : ({ ok: false, error: 'NOT_IN_ROOM', message: 'Not in a room' } satisfies Ack));
    };

    on(EV.hello, (...args) =>
      ackOf(args)({
        ok: true,
        protocolVersion: PROTOCOL_VERSION,
        serverTime: Date.now(),
        tickRate: TICK_RATE,
        snapshotRate: SNAPSHOT_RATE,
      }),
    );
    on(EV.ping, (clientTime, ...rest) => ackOf(rest)({ clientTime, serverTime: Date.now() }));
    on(EV.tracksList, (...args) => ackOf(args)(tracks.list()));
    on(EV.roomCreate, (p, ...rest) => ackOf(rest)(rooms.create(socket.id, obj(p).name, conn, obj(p).trackId)));
    on(EV.roomJoin, (p, ...rest) => ackOf(rest)(rooms.join(socket.id, obj(p).code, obj(p).name, conn)));
    on(EV.roomLeave, (...args) =>
      ackOf(args)(
        rooms.leave(socket.id)
          ? { ok: true }
          : ({ ok: false, error: 'NOT_IN_ROOM', message: 'Not in a room' } satisfies Ack),
      ),
    );
    on(EV.roomStart, (...args) => roomAction(args, (r) => r.start(socket.id)));
    on(EV.roomRestart, (...args) => roomAction(args, (r) => r.restart(socket.id)));
    on(EV.roomAddBot, (...args) => roomAction(args, (r) => r.addBot(socket.id)));
    on(EV.roomRemoveBot, (p, ...rest) => roomAction(rest, (r) => r.removeBot(socket.id, String(obj(p).playerId))));
    on(EV.roomSetTrack, (p, ...rest) => roomAction(rest, (r) => r.setTrack(socket.id, String(obj(p).trackId))));
    on(EV.input, (frames) => rooms.roomOf(socket.id)?.handleInput(socket.id, frames), true);

    socket.on('disconnect', () => rooms.leave(socket.id));
  });

  let metricsTimer: NodeJS.Timeout | null = null;

  return {
    http,
    io,
    rooms,
    loop,
    tracks,
    listen: () =>
      new Promise((resolve, reject) => {
        http.once('error', reject);
        http.listen(config.port, config.host, () => {
          loop.start();
          if (config.metricsIntervalSec > 0) {
            metricsTimer = setInterval(() => {
              const s = loop.takeStats();
              if (rooms.rooms.size === 0) return;
              const heap = process.memoryUsage().heapUsed / 1024 / 1024;
              log.info(
                `[metrics] rooms ${rooms.rooms.size}, players ${rooms.playerCount}, tick avg ${s.avgMs.toFixed(3)} ms, ` +
                  `max ${s.maxMs.toFixed(2)} ms, ticks ${s.ticks}, dropped ${s.droppedMs.toFixed(0)} ms, heap ${heap.toFixed(1)} MB`,
              );
            }, config.metricsIntervalSec * 1000);
            metricsTimer.unref();
          }
          resolve((http.address() as AddressInfo).port);
        });
      }),
    close: async () => {
      loop.stop();
      if (metricsTimer) clearInterval(metricsTimer);
      await new Promise<void>((resolve) => io.close(() => resolve()));
    },
  };
}
