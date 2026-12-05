import {
  COUNTDOWN_SECONDS,
  EV,
  FINISH_TIMEOUT_MS,
  MAX_PLAYERS,
  TICK_RATE,
  type RaceEvent,
  type RoomState,
  type Snapshot,
} from '@chaitech/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { setQuiet } from '../src/log';
import { Room, type PlayerConn } from '../src/Room';
import { RoomManager } from '../src/RoomManager';
import { TrackRegistry } from '../src/tracks';

beforeAll(() => setQuiet(true));

/** Records everything sent to one player. */
class FakeConn implements PlayerConn {
  states: RoomState[] = [];
  snaps: Snapshot[] = [];
  events: RaceEvent[] = [];
  emit(ev: string, payload: unknown) {
    if (ev === EV.roomState) this.states.push(payload as RoomState);
    else if (ev === EV.snapshot) this.snaps.push(payload as Snapshot);
    else if (ev === EV.raceEvent) this.events.push(payload as RaceEvent);
  }
  get lastSnap() {
    return this.snaps[this.snaps.length - 1]!;
  }
}

const tracks = new TrackRegistry('/nonexistent-dir');
let clock = 0;
const newRoom = () => new Room('ABCD', tracks.get('test-oval')!, tracks, () => clock);
const steps = (room: Room, n: number) => {
  for (let i = 0; i < n; i++) room.step();
};

describe('TrackRegistry', () => {
  it('has the built-in tracks, test-oval by default', () => {
    expect(tracks.list().map((t) => t.id)).toEqual(['test-oval', 'test-kidney']);
    expect(tracks.defaultId).toBe('test-oval');
  });
});

describe('RoomManager', () => {
  const mgr = () => new RoomManager(tracks, () => 0.5);

  it('creates a room with a 4-letter code and joins by code (case-insensitive)', () => {
    const m = mgr();
    const a = m.create('a', 'Ali', new FakeConn());
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.code).toMatch(/^[A-Z]{4}$/);
    const b = m.join('b', a.code.toLowerCase(), 'Vali', new FakeConn());
    expect(b.ok && b.room.players.map((p) => p.name)).toEqual(['Ali', 'Vali']);
    expect(m.roomOf('b')?.code).toBe(a.code);
  });

  it('validates names, codes, duplicates, capacity', () => {
    const m = mgr();
    expect(m.create('a', '   ', new FakeConn())).toMatchObject({ ok: false, error: 'INVALID_NAME' });
    const a = m.create('a', 'Ali', new FakeConn());
    if (!a.ok) throw new Error();
    expect(m.create('a', 'Ali', new FakeConn())).toMatchObject({ error: 'ALREADY_IN_ROOM' });
    expect(m.join('x', 'ZZ', 'X', new FakeConn())).toMatchObject({ error: 'INVALID_CODE' });
    expect(m.join('x', 'ZZZZ', 'X', new FakeConn())).toMatchObject({ error: 'ROOM_NOT_FOUND' });
    expect(m.join('x', a.code, 'ali', new FakeConn())).toMatchObject({ error: 'NAME_TAKEN' });
    for (let i = 1; i < MAX_PLAYERS; i++) expect(m.join(`p${i}`, a.code, `P${i}`, new FakeConn()).ok).toBe(true);
    expect(m.join('late', a.code, 'Late', new FakeConn())).toMatchObject({ error: 'ROOM_FULL' });
  });

  it('generates unique codes even when random repeats', () => {
    let i = 0;
    const seq = [0, 0, 0, 0, 0, 0, 0, 0, 0.9, 0.9, 0.9, 0.9];
    const m = new RoomManager(tracks, () => seq[i++ % seq.length]!);
    const a = m.create('a', 'A', new FakeConn());
    const b = m.create('b', 'B', new FakeConn());
    expect(a.ok && b.ok && a.code !== b.code).toBe(true);
  });

  it('migrates host and closes the room when the last human leaves', () => {
    const m = mgr();
    const ca = new FakeConn();
    const cb = new FakeConn();
    const a = m.create('a', 'Ali', ca);
    if (!a.ok) throw new Error();
    m.join('b', a.code, 'Vali', cb);
    const room = m.roomOf('a')!;
    room.addBot('a');
    expect(room.hostId).toBe('a');
    m.leave('a');
    expect(room.hostId).toBe('b');
    expect(cb.states.at(-1)!.hostId).toBe('b');
    m.leave('b'); // only a bot left -> room closes
    expect(m.rooms.size).toBe(0);
    expect(m.roomOf('b')).toBeUndefined();
  });
});

describe('Room race flow', () => {
  it('host-only start, countdown 3-2-1-go with locked inputs, snapshots at 20 Hz', () => {
    const room = newRoom();
    const a = new FakeConn();
    const b = new FakeConn();
    room.addPlayer('a', 'Ali', a);
    room.addPlayer('b', 'Vali', b);
    expect(room.start('b')).toMatchObject({ ok: false, error: 'NOT_HOST' });
    expect(room.start('a')).toEqual({ ok: true });
    expect(room.start('a')).toMatchObject({ error: 'WRONG_PHASE' });

    const startPos = { ...room.players.get('a')!.car };
    // Inputs during the countdown are acked but don't move the car.
    room.handleInput('a', [
      { seq: 1, throttle: 1, brake: 0, steer: 0 },
      { seq: 2, throttle: 1, brake: 0, steer: 0 },
    ]);
    steps(room, COUNTDOWN_SECONDS * TICK_RATE - 1);
    expect(room.phase).toBe('countdown');
    expect(room.players.get('a')!.car).toEqual(startPos);
    expect(room.players.get('a')!.lastAckSeq).toBe(2);
    room.step();
    expect(room.phase).toBe('racing');
    expect(a.events.filter((e) => e.type === 'countdown').map((e) => (e as { value: number }).value)).toEqual([
      3, 2, 1,
    ]);
    expect(a.events.at(-1)).toEqual({ type: 'go' });
    // 180 ticks -> 60 snapshots at 20 Hz
    expect(a.snaps).toHaveLength(60);
    expect(b.snaps).toHaveLength(60);
  });

  it('applies one queued input per tick, acks it, and other players see the car move', () => {
    const room = newRoom();
    const a = new FakeConn();
    const b = new FakeConn();
    room.addPlayer('a', 'Ali', a);
    room.addPlayer('b', 'Vali', b);
    room.start('a');
    steps(room, COUNTDOWN_SECONDS * TICK_RATE);
    const before = { ...room.players.get('a')!.car };
    for (let seq = 1; seq <= 60; seq++) {
      clock += 1000 / 60; // real time passes, so the rate limiter refills
      room.handleInput('a', { seq: 100 + seq, throttle: 1, brake: 0, steer: 0 });
      room.step();
    }
    const after = room.players.get('a')!.car;
    expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(5);
    expect(room.players.get('a')!.lastAckSeq).toBe(160);
    expect(a.lastSnap.lastAckSeq).toBe(160);
    const seenByB = b.lastSnap.cars.find((c) => c.id === 'a')!;
    expect(seenByB.x).toBeCloseTo(after.x, 6);
    // b sent nothing -> b's car did not move (input-driven)
    const bCar = room.players.get('b')!.car;
    expect(bCar.speed).toBe(0);
  });

  it('ignores duplicate/old seqs, rate-limits floods, caps batch size', () => {
    const room = newRoom();
    room.addPlayer('a', 'Ali', new FakeConn());
    const p = room.players.get('a')!;
    room.handleInput('a', { seq: 5, throttle: 1, brake: 0, steer: 0 });
    room.handleInput('a', { seq: 5, throttle: 1, brake: 0, steer: 0 });
    room.handleInput('a', { seq: 3, throttle: 1, brake: 0, steer: 0 });
    room.handleInput('a', { seq: 'x' });
    expect(p.queue.map((f) => f.seq)).toEqual([5]);
    room.handleInput(
      'a',
      Array.from({ length: 50 }, (_, i) => ({ seq: 10 + i, throttle: 1, brake: 0, steer: 0 })),
    );
    expect(p.queue).toHaveLength(11); // batch capped at INPUT_BATCH_MAX (10)
    // flood without time passing -> token bucket empties
    for (let i = 0; i < 20; i++)
      room.handleInput(
        'a',
        Array.from({ length: 10 }, (_, k) => ({ seq: 100 + i * 10 + k, throttle: 1, brake: 0, steer: 0 })),
      );
    expect(p.queue.length).toBeLessThanOrEqual(30);
    expect(p.lastAckSeq).toBeGreaterThan(0); // overflow dropped + acked
  });

  it('bots race 3 laps, results are ranked, host restarts to lobby', () => {
    clock = 0;
    const room = newRoom();
    const a = new FakeConn();
    room.addPlayer('a', 'Ali', a);
    expect(room.addBot('a').ok).toBe(true);
    expect(room.addBot('a').ok).toBe(true);
    expect(room.players.size).toBe(3);
    room.start('a');
    // Human never drives; bots finish, then the 30 s timeout ends the race.
    let guard = 0;
    while (room.phase !== 'finished' && guard++ < TICK_RATE * 400) room.step();
    expect(room.phase).toBe('finished');
    const res = room.results!;
    expect(res.map((r) => r.place)).toEqual([1, 2, 3]);
    expect(res[0]!.finished && res[1]!.finished).toBe(true);
    expect(res[2]).toMatchObject({ id: 'a', finished: false, totalTimeMs: null });
    expect(res[0]!.totalTimeMs!).toBeLessThanOrEqual(res[1]!.totalTimeMs!);
    expect(res[0]!.lapTimesMs).toHaveLength(3);
    const types = a.events.map((e) => e.type);
    expect(types.filter((t) => t === 'lap')).toHaveLength(6);
    expect(types.filter((t) => t === 'finish')).toHaveLength(2);
    expect(types).toContain('timeout-started');
    expect(types.at(-1)).toBe('results');
    // timeout measured from the first finisher
    const firstFinish = (a.events.find((e) => e.type === 'finish') as { totalTimeMs: number }).totalTimeMs;
    expect(room.raceTimeMs - firstFinish).toBeCloseTo(FINISH_TIMEOUT_MS, -2);

    expect(room.restart('a')).toEqual({ ok: true });
    expect(room.phase).toBe('lobby');
    expect(room.results).toBeNull();
    expect(room.players.get('a')!.progress.lap).toBe(0);
    // full loop repeats without restarting the server
    expect(room.start('a').ok).toBe(true);
  });

  it('ends immediately when everyone finished; a leaving racer ends the race for the rest', () => {
    const room = newRoom();
    const a = new FakeConn();
    room.addPlayer('a', 'Ali', a);
    room.addPlayer('b', 'Vali', new FakeConn());
    room.addBot('a');
    room.start('a');
    steps(room, COUNTDOWN_SECONDS * TICK_RATE + 10);
    // Two humans idle; bot races. When both humans leave the race... a stays, b leaves.
    expect(room.removePlayer('b')).toBe(false);
    expect(a.events.at(-1)).toMatchObject({ type: 'player-left', playerId: 'b' });
    let guard = 0;
    while (room.phase !== 'finished' && guard++ < TICK_RATE * 400) room.step();
    expect(room.phase).toBe('finished');
  });

  it('track select in lobby moves cars to the new grid', () => {
    const room = newRoom();
    room.addPlayer('a', 'Ali', new FakeConn());
    expect(room.setTrack('a', 'nope')).toMatchObject({ error: 'UNKNOWN_TRACK' });
    expect(room.setTrack('a', 'test-kidney')).toEqual({ ok: true });
    const g = tracks.get('test-kidney')!.grid[0]!;
    expect(room.players.get('a')!.car).toMatchObject({ x: g.x, z: g.z });
    expect(room.getState().trackId).toBe('test-kidney');
  });
});
