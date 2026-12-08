// Crashes on the server: barrier and car-car hits damage cars, parts come off as debris events,
// damage shows up in snapshots, and every race starts with a repaired car.

import {
  COUNTDOWN_SECONDS,
  EV,
  TICK_RATE,
  carCondition,
  createCar,
  handlingFromDamage,
  type RaceEvent,
  type Snapshot,
} from '@chaitech/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { setQuiet } from '../src/log';
import { Room, type PlayerConn } from '../src/Room';
import { TrackRegistry } from '../src/tracks';

beforeAll(() => setQuiet(true));

class FakeConn implements PlayerConn {
  snaps: Snapshot[] = [];
  events: RaceEvent[] = [];
  emit(ev: string, payload: unknown) {
    if (ev === EV.snapshot) this.snaps.push(payload as Snapshot);
    else if (ev === EV.raceEvent) this.events.push(payload as RaceEvent);
  }
  of<T extends RaceEvent['type']>(type: T) {
    return this.events.filter((e): e is Extract<RaceEvent, { type: T }> => e.type === type);
  }
}

const tracks = new TrackRegistry('/nonexistent-dir');
let clock = 0;

function racingRoom(ids: string[]) {
  const room = new Room('CRSH', tracks.get('test-oval')!, tracks, () => clock);
  const conns = ids.map((id) => {
    const c = new FakeConn();
    room.addPlayer(id, id.toUpperCase(), c);
    return c;
  });
  room.start(ids[0]!);
  for (let i = 0; i < COUNTDOWN_SECONDS * TICK_RATE; i++) room.step();
  expect(room.phase).toBe('racing');
  return { room, conns };
}

/** Feed `n` input frames to a player, one per tick. */
function drive(room: Room, id: string, n: number, input = { throttle: 1, brake: 0, steer: 0 }) {
  const p = room.players.get(id)!;
  for (let i = 0; i < n; i++) {
    clock += 1000 / 60;
    room.handleInput(id, { seq: p.lastQueuedSeq + 1, ...input });
    room.step();
  }
}

describe('server crash damage', () => {
  it('hitting the barrier at speed damages the front and throws off the bumper', () => {
    const { room, conns } = racingRoom(['a']);
    const p = room.players.get('a')!;
    // Point the car straight at the outer barrier of the bottom straight at full speed.
    p.car = { ...createCar(0, -55, Math.PI), speed: 38 };
    drive(room, 'a', 30);
    const crashes = conns[0]!.of('crash');
    expect(crashes.length).toBeGreaterThanOrEqual(1);
    expect(crashes[0]).toMatchObject({ playerId: 'a', with: null, zone: 'front' });
    expect(crashes[0]!.severity).toBeGreaterThan(1);
    const parts = conns[0]!.of('part-detached');
    expect(parts.map((e) => e.debris.part)).toContain('frontBumper');
    const piece = parts.find((e) => e.debris.part === 'frontBumper')!;
    expect(piece.debris.y).toBeGreaterThan(0);
    expect(piece.raceTimeMs).toBeGreaterThan(0);
    // handling got worse and the server uses it
    expect(p.handling.maxSpeedMul).toBeLessThan(1);
    expect(p.handling).toEqual(handlingFromDamage(p.damage));
  });

  it('scraping along the wall does not count as a crash every tick (cooldown + speed threshold)', () => {
    const { room, conns } = racingRoom(['a']);
    const p = room.players.get('a')!;
    p.car = { ...createCar(0, -55, Math.PI), speed: 38 };
    drive(room, 'a', 240, { throttle: 1, brake: 0, steer: 0 }); // keeps pushing into the barrier for 4 s
    expect(conns[0]!.of('crash').length).toBeLessThanOrEqual(3);
  });

  it('every crash makes the car worse', () => {
    const { room } = racingRoom(['a']);
    const p = room.players.get('a')!;
    const conditions: number[] = [carCondition(p.damage)];
    for (let i = 0; i < 4; i++) {
      p.car = { ...createCar(0, -55, Math.PI), speed: 30 };
      drive(room, 'a', 40);
      conditions.push(carCondition(p.damage));
    }
    for (let i = 1; i < conditions.length; i++) expect(conditions[i]).toBeLessThan(conditions[i - 1]!);
  });

  it('two cars crashing damage each other on the side that hit', () => {
    const { room, conns } = racingRoom(['a', 'b']);
    const a = room.players.get('a')!;
    const b = room.players.get('b')!;
    // a drives east (+X) into b, which faces +Z: b's right side is -X, so a hits b's right door
    a.car = { ...createCar(-4, -50, Math.PI / 2), speed: 30 };
    b.car = createCar(0, -50, 0);
    drive(room, 'a', 20);
    const crashes = conns[1]!.of('crash');
    const onA = crashes.find((e) => e.playerId === 'a')!;
    const onB = crashes.find((e) => e.playerId === 'b')!;
    expect(onA).toMatchObject({ with: 'b', zone: 'front' });
    expect(onB).toMatchObject({ with: 'a', zone: 'right' });
    // a 30 m/s T-bone rips off b's mirror at least
    expect(conns[1]!.of('part-detached').some((e) => e.playerId === 'b' && e.debris.part === 'rightMirror')).toBe(true);
  });

  it('snapshots carry damage; restart repairs the car', () => {
    const { room, conns } = racingRoom(['a']);
    const p = room.players.get('a')!;
    p.car = { ...createCar(0, -55, Math.PI), speed: 38 };
    drive(room, 'a', 30);
    const snap = conns[0]!.snaps.at(-1)!;
    const car = snap.cars.find((c) => c.id === 'a')!;
    expect(car.damage.parts[0]).toBe(0); // front bumper gone
    expect(car.condition).toBeLessThan(1);
    expect(car.damage).toEqual(p.damage);
    // finish the race by timeout is long; end it via the only racer leaving? Use restart path:
    (room as unknown as { endRace(): void }).endRace();
    expect(room.restart('a').ok).toBe(true);
    expect(p.damage.parts.every((h) => h === 1)).toBe(true);
    expect(p.handling.maxSpeedMul).toBe(1);
  });

  it('no damage outside the race (lobby/countdown)', () => {
    const room = new Room('LOBY', tracks.get('test-oval')!, tracks, () => clock);
    const c = new FakeConn();
    room.addPlayer('a', 'A', c);
    for (let i = 0; i < 120; i++) room.step();
    expect(c.of('crash')).toHaveLength(0);
  });
});
