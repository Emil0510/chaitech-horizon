// A6 load/leak check: N rooms x (1 socket client + 3 bots) racing for a while, repeated in rounds.
// Usage: npm run loadtest            (defaults: 10 rooms, 3 rounds of 20 s)
//        ROOMS=20 ROUNDS=5 SECONDS=30 npm run loadtest
// Reports tick time and heap after each round; heap should stay flat across rounds.

import { EV, PROTOCOL_VERSION, type ClientToServerEvents, type ServerToClientEvents } from '@chaitech/shared';
import { io as connect, type Socket } from 'socket.io-client';
import { createGameServer } from '../src/app';
import { loadConfig } from '../src/config';
import { setQuiet } from '../src/log';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

const ROOMS = Number(process.env.ROOMS ?? 10);
const ROUNDS = Number(process.env.ROUNDS ?? 3);
const SECONDS = Number(process.env.SECONDS ?? 20);

const gc = (globalThis as { gc?: () => void }).gc;
const heapMb = () => {
  gc?.();
  return process.memoryUsage().heapUsed / 1024 / 1024;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function round(url: string): Promise<void> {
  const clients: Client[] = [];
  const timers: NodeJS.Timeout[] = [];
  for (let i = 0; i < ROOMS; i++) {
    const c: Client = connect(url, { transports: ['websocket'], forceNew: true });
    clients.push(c);
    await new Promise((r) => c.once('connect', () => r(null)));
    await c.emitWithAck(EV.hello, { protocolVersion: PROTOCOL_VERSION });
    const res = await c.emitWithAck(EV.roomCreate, { name: `Load ${i}` });
    if (!res.ok) throw new Error(res.message);
    for (let b = 0; b < 3; b++) await c.emitWithAck(EV.roomAddBot);
    await c.emitWithAck(EV.roomStart);
    let seq = 0;
    timers.push(
      setInterval(() => {
        const frames = [1, 2, 3].map(() => ({ seq: ++seq, throttle: 1, brake: 0, steer: Math.sin(seq / 50) }));
        c.emit(EV.input, frames);
      }, 50),
    );
  }
  await sleep(SECONDS * 1000);
  timers.forEach(clearInterval);
  clients.forEach((c) => c.close());
  await sleep(500);
}

async function main() {
  setQuiet(true);
  const server = createGameServer({ ...loadConfig(), port: 0, host: '127.0.0.1', metricsIntervalSec: 0 });
  const port = await server.listen();
  const url = `http://127.0.0.1:${port}`;
  console.log(
    `load test: ${ROOMS} rooms x 4 cars, ${ROUNDS} rounds x ${SECONDS} s${gc ? '' : ' (run with --expose-gc for exact heap)'}`,
  );
  const base = heapMb();
  console.log(`heap at start: ${base.toFixed(1)} MB`);
  for (let r = 1; r <= ROUNDS; r++) {
    server.loop.takeStats();
    await round(url);
    const s = server.loop.takeStats();
    console.log(
      `round ${r}: tick avg ${s.avgMs.toFixed(3)} ms, max ${s.maxMs.toFixed(2)} ms (budget 16.7), ` +
        `dropped ${s.droppedMs.toFixed(0)} ms, rooms left ${server.rooms.rooms.size}, heap ${heapMb().toFixed(1)} MB`,
    );
  }
  const leftover = server.rooms.rooms.size;
  await server.close();
  const end = heapMb();
  console.log(`heap at end: ${end.toFixed(1)} MB (delta ${(end - base).toFixed(1)} MB), rooms left: ${leftover}`);
  process.exit(leftover === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
