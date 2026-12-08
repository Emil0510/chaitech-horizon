import { describe, expect, it } from 'vitest';
import {
  CAR_PARTS,
  DEBRIS,
  TEST_OVAL,
  TICK_DT,
  advanceDebris,
  buildTrack,
  createCar,
  createDebris,
  debrisOpacity,
  isDebrisExpired,
  partIndex,
  queryTrack,
  stepDebris,
  type CarState,
  type Debris,
} from '../src';

const HOOD = partIndex('hood');
const FRONT_BUMPER = partIndex('frontBumper');

/** Run a piece for `seconds`, returning every state. */
function fly(d: Debris, seconds: number, track = undefined as ReturnType<typeof buildTrack> | undefined): Debris[] {
  const out = [d];
  let s = d;
  for (let i = 0; i < seconds * 60; i++) out.push((s = stepDebris(s, TICK_DT, track)));
  return out;
}

const lowest = (d: Debris) => {
  const cp = Math.cos(d.pitch);
  const h =
    Math.abs(cp * Math.sin(d.roll)) * d.hx +
    Math.abs(cp * Math.cos(d.roll)) * d.hy +
    Math.abs(Math.sin(d.pitch)) * d.hz;
  return d.y - h;
};

describe('createDebris', () => {
  it('starts where the part is mounted on the car', () => {
    const north = createDebris(createCar(10, 20, 0), FRONT_BUMPER, 0, 1, 1, 'a');
    expect(north).toMatchObject({ part: 'frontBumper', x: 10, y: 0.35, yaw: 0, ageMs: 0, resting: false });
    expect(north.z).toBeCloseTo(22.05, 9);
    const east = createDebris(createCar(0, 0, Math.PI / 2), FRONT_BUMPER, 1, 0, 1, 'b');
    expect(east.x).toBeCloseTo(2.05, 9);
    expect(east.z).toBeCloseTo(0, 9);
    expect([east.hx * 2, east.hy * 2, east.hz * 2]).toEqual(CAR_PARTS[FRONT_BUMPER]!.size);
  });

  it('is deterministic per seed (every client sees the same piece)', () => {
    const car: CarState = { ...createCar(0, 0, 0.3), speed: 25 };
    expect(createDebris(car, HOOD, 0, 1, 42, 'x')).toEqual(createDebris(car, HOOD, 0, 1, 42, 'x'));
    expect(createDebris(car, HOOD, 0, 1, 42, 'x')).not.toEqual(createDebris(car, HOOD, 0, 1, 43, 'x'));
    // and so is the whole flight
    const a = fly(createDebris(car, HOOD, 0, 1, 7, 'x'), 5).at(-1);
    const b = fly(createDebris(car, HOOD, 0, 1, 7, 'x'), 5).at(-1);
    expect(a).toEqual(b);
  });

  it('pops up and away from the obstacle', () => {
    const d = createDebris(createCar(0, 0, 0), FRONT_BUMPER, 0, 1, 3, 'x'); // parked car hit at the front
    expect(d.vy).toBeGreaterThan(0);
    expect(d.vz).toBeLessThan(0); // knocked back, away from the hit
  });
});

describe('stepDebris: falling to the ground', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    it(`seed ${seed}: falls, never sinks into the ground, bounces and comes to rest lying flat`, () => {
      const car: CarState = { ...createCar(0, 0, 0), speed: 30 };
      const path = fly(createDebris(car, HOOD, 0, 1, seed, 'x'), 12);
      for (const s of path) expect(lowest(s)).toBeGreaterThanOrEqual(-1e-6);
      const end = path.at(-1)!;
      expect(end.resting).toBe(true);
      // lies flat on its widest side: centre at half its thickness
      expect(end.y).toBeCloseTo(end.hy, 6);
      expect(Math.abs(Math.cos(end.pitch) * Math.cos(end.roll))).toBeCloseTo(1, 6);
      // kept the car's momentum: slid well ahead before stopping
      expect(end.z).toBeGreaterThan(5);
      // it was in the air at some point and landed
      expect(Math.max(...path.map((s) => s.y))).toBeGreaterThan(CAR_PARTS[HOOD]!.y);
    });
  }

  it('bounces on a hard landing', () => {
    const d: Debris = { ...createDebris(createCar(0, 0, 0), FRONT_BUMPER, 0, 1, 1, 'x'), y: 3, vy: -8 };
    const path = fly(d, 3);
    const bounced = path.some((s, i) => i > 0 && path[i - 1]!.vy < 0 && s.vy > 0);
    expect(bounced).toBe(true);
  });

  it('a door comes to rest lying on its side, not standing on its edge', () => {
    const end = fly(createDebris({ ...createCar(0, 0, 0), speed: 15 }, partIndex('leftDoor'), 1, 0, 9, 'x'), 12).at(
      -1,
    )!;
    expect(end.resting).toBe(true);
    expect(end.y).toBeCloseTo(end.hx, 6); // door is 0.08 m thick in X: lies flat on its face
  });

  it('stays inside the track barrier', () => {
    const track = buildTrack(TEST_OVAL);
    // Car hits the south barrier hard, pieces fly towards the wall.
    const car: CarState = { ...createCar(0, -62, Math.PI), speed: 35 };
    for (const s of fly(createDebris(car, FRONT_BUMPER, 0, -1, 5, 'x'), 10, track))
      expect(Math.abs(queryTrack(track, s.x, s.z).lateral)).toBeLessThanOrEqual(track.barrierDist + 1e-6);
  });
});

describe('lifetime', () => {
  it('disappears after 15 s, fading out over the last second', () => {
    const d = createDebris(createCar(0, 0, 0), HOOD, 0, 1, 1, 'x');
    expect(DEBRIS.lifetimeMs).toBe(15_000);
    const at = (ms: number) => advanceDebris(d, ms, TICK_DT);
    expect(isDebrisExpired(at(14_000))).toBe(false);
    expect(debrisOpacity(at(13_000))).toBe(1);
    expect(debrisOpacity(at(14_500))).toBeCloseTo(0.5, 1);
    const gone = at(15_000);
    expect(isDebrisExpired(gone)).toBe(true);
    expect(debrisOpacity(gone)).toBe(0);
  });
});
