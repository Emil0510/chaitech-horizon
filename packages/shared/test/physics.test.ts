import { describe, expect, it } from 'vitest';
import {
  CAR,
  TEST_OVAL,
  TICK_DT,
  buildTrack,
  createCar,
  queryTrack,
  replayInputs,
  resolveCarCollisions,
  sanitizeInput,
  stepCar,
  type CarState,
  type ControlInput,
} from '../src';

const track = buildTrack(TEST_OVAL);

/** Scripted, deterministic input sequence. */
function script(n: number): ControlInput[] {
  const out: ControlInput[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      throttle: i % 200 < 150 ? 1 : 0,
      brake: i % 200 >= 170 ? 0.7 : 0,
      steer: Math.sin(i / 40) * 0.8,
    });
  }
  return out;
}

function drive(start: CarState, inputs: ControlInput[], withTrack = true): CarState {
  let s = start;
  for (const i of inputs) s = stepCar(s, i, TICK_DT, withTrack ? track : undefined);
  return s;
}

describe('stepCar', () => {
  it('is deterministic: same inputs give bit-identical state', () => {
    const g = track.grid[0]!;
    const a = drive(createCar(g.x, g.z, g.heading), script(1200));
    const b = drive(createCar(g.x, g.z, g.heading), script(1200));
    expect(a).toEqual(b);
    expect(Object.is(a.x, b.x) && Object.is(a.z, b.z)).toBe(true);
  });

  it('does not mutate its input state', () => {
    const s = createCar(0, 0, 0);
    const copy = { ...s };
    stepCar(s, { throttle: 1, brake: 0, steer: 1 }, TICK_DT);
    expect(s).toEqual(copy);
  });

  it('accelerates forward (+Z at heading 0) and stays under top speed', () => {
    const s = drive(createCar(0, 0, 0), Array(60 * 20).fill({ throttle: 1, brake: 0, steer: 0 }), false);
    expect(s.z).toBeGreaterThan(100);
    expect(Math.abs(s.x)).toBeLessThan(1e-9);
    expect(s.speed).toBeGreaterThan(CAR.maxSpeed * 0.8);
    expect(s.speed).toBeLessThanOrEqual(CAR.maxSpeed);
  });

  it('brakes to a stop, then reverses up to max reverse speed', () => {
    let s: CarState = { ...createCar(0, 0, 0), speed: 30 };
    s = drive(s, Array(60).fill({ throttle: 0, brake: 1, steer: 0 }), false);
    expect(s.speed).toBeLessThanOrEqual(0);
    s = drive(s, Array(60 * 10).fill({ throttle: 0, brake: 1, steer: 0 }), false);
    expect(s.speed).toBeLessThan(0);
    expect(s.speed).toBeGreaterThanOrEqual(-CAR.maxReverseSpeed);
  });

  it('coasts to a full stop', () => {
    const s = drive(
      { ...createCar(0, 0, 0), speed: 20 },
      Array(60 * 30).fill({ throttle: 0, brake: 0, steer: 0 }),
      false,
    );
    expect(s.speed).toBe(0);
  });

  it('steer right decreases heading; cannot turn while stopped', () => {
    const moving = stepCar({ ...createCar(0, 0, 0), speed: 20 }, { throttle: 0, brake: 0, steer: 1 }, TICK_DT);
    expect(moving.heading).toBeLessThan(0);
    const stopped = stepCar(createCar(0, 0, 0), { throttle: 0, brake: 0, steer: 1 }, TICK_DT);
    expect(stopped.heading).toBe(0);
  });

  it('turning at speed creates drift slip that grip removes', () => {
    let s: CarState = { ...createCar(0, 0, 0), speed: 35 };
    s = drive(s, Array(30).fill({ throttle: 1, brake: 0, steer: 1 }), false);
    expect(s.slip).toBeLessThan(0); // right turn -> slides outward (left)
    s = drive(s, Array(120).fill({ throttle: 1, brake: 0, steer: 0 }), false);
    expect(Math.abs(s.slip)).toBeLessThan(0.05);
  });

  it('grass is slower than road', () => {
    const g = track.grid[0]!;
    // Car on the road, straight down the bottom straight
    const road = drive(createCar(-30, -50, Math.PI / 2), Array(120).fill({ throttle: 1, brake: 0, steer: 0 }));
    // Same, but shifted onto the grass (road half width 7, barrier at 15)
    const grass = drive(createCar(-30, -61, Math.PI / 2), Array(120).fill({ throttle: 1, brake: 0, steer: 0 }));
    expect(Math.abs(queryTrack(track, grass.x, grass.z).lateral)).toBeGreaterThan(track.halfWidth);
    expect(grass.speed).toBeLessThan(road.speed * 0.8);
    expect(g).toBeDefined();
  });

  it('edge barrier keeps the car inside the track area', () => {
    // Drive straight out of the oval at full speed.
    const s = drive({ ...createCar(0, -50, Math.PI), speed: 40 }, Array(300).fill({ throttle: 1, brake: 0, steer: 0 }));
    const q = queryTrack(track, s.x, s.z);
    expect(Math.abs(q.lateral)).toBeLessThanOrEqual(track.barrierDist - CAR.radius + 1e-6);
  });

  it('replayInputs equals stepping one by one', () => {
    const start = createCar(0, -50, Math.PI / 2);
    const inputs = script(90);
    expect(replayInputs(start, inputs, TICK_DT, track)).toEqual(drive(start, inputs));
  });
});

describe('resolveCarCollisions', () => {
  it('pushes overlapping cars apart to at least 2 radii and slows closing cars', () => {
    const a: CarState = { ...createCar(0, 0, Math.PI / 2), speed: 20 }; // moving +x
    const b: CarState = { ...createCar(1, 0, -Math.PI / 2), speed: 20 }; // moving -x
    const [ra, rb] = resolveCarCollisions([a, b]);
    expect(Math.hypot(rb!.x - ra!.x, rb!.z - ra!.z)).toBeCloseTo(CAR.radius * 2, 6);
    expect(ra!.speed).toBeLessThan(20);
    expect(a.x).toBe(0); // inputs untouched
  });

  it('separates cars that are exactly on top of each other', () => {
    const [ra, rb] = resolveCarCollisions([createCar(5, 5, 0), createCar(5, 5, 0)]);
    expect(Math.hypot(rb!.x - ra!.x, rb!.z - ra!.z)).toBeCloseTo(CAR.radius * 2, 6);
  });

  it('leaves distant cars alone', () => {
    const cars = [createCar(0, 0, 0), createCar(10, 0, 0)];
    expect(resolveCarCollisions(cars)).toEqual(cars);
  });
});

describe('sanitizeInput', () => {
  it('clamps ranges and rejects bad seq', () => {
    expect(sanitizeInput({ seq: 3, throttle: 5, brake: -1, steer: -9 })).toEqual({
      seq: 3,
      throttle: 1,
      brake: 0,
      steer: -1,
    });
    expect(sanitizeInput({ seq: 1, throttle: NaN, brake: 'x', steer: Infinity })).toEqual({
      seq: 1,
      throttle: 0,
      brake: 0,
      steer: 0,
    });
    expect(sanitizeInput({ seq: 0, throttle: 1 })).toBeNull();
    expect(sanitizeInput({ seq: 1.5 })).toBeNull();
    expect(sanitizeInput(null)).toBeNull();
    expect(sanitizeInput('hi')).toBeNull();
  });
});
