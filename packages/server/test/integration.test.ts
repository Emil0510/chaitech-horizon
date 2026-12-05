// End-to-end over real sockets: two clients, create/join, start, drive, snapshots.
// This is the "2 tabs see each other drive" checkpoint without a browser.

import {
  EV,
  PROTOCOL_VERSION,
  type ClientToServerEvents,
  type InputFrame,
  type RaceEvent,
  type RoomState,
  type ServerToClientEvents,
  type Snapshot,
} from '@chaitech/shared';
import { io as connect, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGameServer, isAllowedOrigin, type GameServer } from '../src/app';
import { loadConfig } from '../src/config';
import { setQuiet } from '../src/log';

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let server: GameServer;
let url = '';
const clients: Client[] = [];

beforeAll(async () => {
  setQuiet(true);
  server = createGameServer({
    ...loadConfig({}),
    port: 0,
    host: '127.0.0.1',
    metricsIntervalSec: 0,
    tracksDir: '/none',
  });
  const port = await server.listen();
  url = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  for (const c of clients) c.close();
  await server.close();
});

function client(): Promise<Client> {
  const c: Client = connect(url, { transports: ['websocket'], forceNew: true });
  clients.push(c);
  return new Promise((resolve, reject) => {
    c.once('connect', () => resolve(c));
    c.once('connect_error', reject);
  });
}

const waitFor = <T>(c: Client, ev: keyof ServerToClientEvents, pred: (x: T) => boolean, ms = 8000) =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${ev}`)), ms);
    const h = (x: T) => {
      if (pred(x)) {
        clearTimeout(timer);
        c.off(ev, h as never);
        resolve(x);
      }
    };
    c.on(ev, h as never);
  });

describe('socket server', () => {
  it('hello round-trip', async () => {
    const c = await client();
    const res = await c.emitWithAck(EV.hello, { protocolVersion: PROTOCOL_VERSION });
    expect(res).toMatchObject({ ok: true, protocolVersion: PROTOCOL_VERSION, tickRate: 60, snapshotRate: 20 });
    const ping = await c.emitWithAck(EV.ping, 123);
    expect(ping.clientTime).toBe(123);
  });

  it('two clients: create, join, start, drive; both see the car move', async () => {
    const a = await client();
    const b = await client();
    const created = await a.emitWithAck(EV.roomCreate, { name: 'Ali' });
    if (!created.ok) throw new Error(created.message);
    const joinedState = waitFor<RoomState>(a, EV.roomState, (s) => s.players.length === 2);
    const joined = await b.emitWithAck(EV.roomJoin, { code: created.code, name: 'Vali' });
    expect(joined.ok).toBe(true);
    expect((await joinedState).players.map((p) => p.name)).toEqual(['Ali', 'Vali']);

    expect(await b.emitWithAck(EV.roomStart)).toMatchObject({ ok: false, error: 'NOT_HOST' });
    const go = waitFor<RaceEvent>(b, EV.raceEvent, (e) => e.type === 'go');
    expect(await a.emitWithAck(EV.roomStart)).toEqual({ ok: true });
    await go;

    const aId = created.playerId;
    const first = await waitFor<Snapshot>(b, EV.snapshot, (s) => s.phase === 'racing');
    const start = first.cars.find((c) => c.id === aId)!;

    // a drives: 60 Hz inputs, batched in 3s, for ~1.5 s
    let seq = 0;
    const timer = setInterval(() => {
      const batch: InputFrame[] = [];
      for (let i = 0; i < 3; i++) batch.push({ seq: ++seq, throttle: 1, brake: 0, steer: 0 });
      a.emit(EV.input, batch);
    }, 50);
    await new Promise((r) => setTimeout(r, 1500));
    clearInterval(timer);

    const snapB = await waitFor<Snapshot>(b, EV.snapshot, () => true);
    const snapA = await waitFor<Snapshot>(a, EV.snapshot, (s) => s.lastAckSeq >= seq - 3);
    const movedB = snapB.cars.find((c) => c.id === aId)!;
    expect(Math.hypot(movedB.x - start.x, movedB.z - start.z)).toBeGreaterThan(10);
    expect(snapA.lastAckSeq).toBeGreaterThan(60);
    expect(snapB.lastAckSeq).toBe(0); // b sent nothing

    // leave: a's departure migrates host to b
    const st = waitFor<RoomState>(b, EV.roomState, (s) => s.players.length === 1);
    expect(await a.emitWithAck(EV.roomLeave)).toEqual({ ok: true });
    expect((await st).hostId).toBe(joined.ok ? joined.playerId : '');
  });

  it('rejects garbage payloads without crashing', async () => {
    const c = await client();
    // @ts-expect-error deliberately wrong payload
    expect(await c.emitWithAck(EV.roomCreate, 'nonsense')).toMatchObject({ ok: false, error: 'INVALID_NAME' });
    expect(await c.emitWithAck(EV.roomStart)).toMatchObject({ ok: false, error: 'NOT_IN_ROOM' });
    // @ts-expect-error deliberately wrong payload
    c.emit(EV.input, { evil: true });
    expect(await c.emitWithAck(EV.hello, { protocolVersion: 1 })).toMatchObject({ ok: true });
  });

  it('closes the room when everyone disconnects', async () => {
    const c = await client();
    const r = await c.emitWithAck(EV.roomCreate, { name: 'Solo' });
    expect(r.ok).toBe(true);
    const before = server.rooms.rooms.size;
    c.close();
    await new Promise((res) => setTimeout(res, 300));
    expect(server.rooms.rooms.size).toBe(before - 1);
  });
});

describe('CORS', () => {
  it('allows localhost and LAN, blocks public origins by default', () => {
    expect(isAllowedOrigin('http://localhost:5173', undefined)).toBe(true);
    expect(isAllowedOrigin('http://192.168.1.20:5173', undefined)).toBe(true);
    expect(isAllowedOrigin('http://10.0.0.5:5173', undefined)).toBe(true);
    expect(isAllowedOrigin('http://172.20.1.1:5173', undefined)).toBe(true);
    expect(isAllowedOrigin('https://evil.example.com', undefined)).toBe(false);
    expect(isAllowedOrigin('https://evil.example.com', '*')).toBe(true);
    expect(isAllowedOrigin(undefined, undefined)).toBe(true);
  });
});
