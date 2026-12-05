import { describe, expect, it } from 'vitest';
import {
  BUILTIN_TRACKS,
  TEST_OVAL,
  TICK_DT,
  TICK_MS,
  advanceProgress,
  botInput,
  buildTrack,
  createCar,
  createProgress,
  rankCars,
  stepCar,
  type CarState,
  type RaceProgress,
  type Track,
} from '../src';

interface SimCar {
  id: string;
  car: CarState;
  progress: RaceProgress;
  lapEvents: number;
}

/** Headless race: bots drive with the real stepCar until all finish or time runs out. */
function simulate(track: Track, ids: string[], maxSeconds: number, skills: number[] = []) {
  const cars: SimCar[] = ids.map((id, i) => {
    const g = track.grid[i]!;
    return { id, car: createCar(g.x, g.z, g.heading), progress: createProgress(), lapEvents: 0 };
  });
  let tick = 0;
  const maxTicks = maxSeconds * 60;
  while (tick < maxTicks && !cars.every((c) => c.progress.finished)) {
    tick++;
    for (const [i, c] of cars.entries()) {
      const prev = c.car;
      c.car = stepCar(prev, botInput(track, prev, { skill: skills[i] ?? 0.85 }), TICK_DT, track);
      const r = advanceProgress(c.progress, track, prev.x, prev.z, c.car.x, c.car.z, tick * TICK_MS);
      c.progress = r.progress;
      c.lapEvents += r.events.filter((e) => e.type === 'lap').length;
    }
  }
  return { cars, tick };
}

describe('headless race', () => {
  for (const def of BUILTIN_TRACKS) {
    it(`${def.id}: a bot completes 3 laps`, () => {
      const track = buildTrack(def);
      const { cars } = simulate(track, ['a'], 240);
      const c = cars[0]!;
      expect(c.progress.finished).toBe(true);
      expect(c.progress.lap).toBe(3);
      expect(c.lapEvents).toBe(3);
      expect(c.progress.lapTimesMs).toHaveLength(3);
      // laps take a plausible time, all similar
      for (const t of c.progress.lapTimesMs) {
        expect(t).toBeGreaterThan(5_000);
        expect(t).toBeLessThan(60_000);
      }
      expect(c.progress.finishTimeMs).toBeCloseTo(
        c.progress.lapTimesMs.reduce((a, b) => a + b, 0),
        6,
      );
    });
  }

  it('ranks a faster bot ahead and orders finishers by time', () => {
    const track = buildTrack(TEST_OVAL);
    const { cars } = simulate(track, ['slow', 'fast'], 300, [0.5, 1]);
    const fast = cars.find((c) => c.id === 'fast')!;
    const slow = cars.find((c) => c.id === 'slow')!;
    expect(fast.progress.finished && slow.progress.finished).toBe(true);
    expect(fast.progress.finishTimeMs!).toBeLessThan(slow.progress.finishTimeMs!);
    const order = rankCars(
      track,
      cars.map((c) => ({ id: c.id, progress: c.progress, x: c.car.x, z: c.car.z })),
    );
    expect(order).toEqual(['fast', 'slow']);
  });

  it('ranks mid-race by gates passed, then distance to next gate', () => {
    const track = buildTrack(TEST_OVAL);
    const { cars } = simulate(track, ['slow', 'fast'], 20, [0.4, 1]);
    const order = rankCars(
      track,
      cars.map((c) => ({ id: c.id, progress: c.progress, x: c.car.x, z: c.car.z })),
    );
    expect(order[0]).toBe('fast');
  });
});

describe('advanceProgress anti-shortcut', () => {
  const track = buildTrack(TEST_OVAL);
  // Gates on TEST_OVAL: 0 at (0,-50) dir +x, 1 at (95,0) dir +z, 2 at (0,50) dir -x, 3 at (-95,0) dir -z
  const cross = (p: RaceProgress, ax: number, az: number, bx: number, bz: number, t = 1000) =>
    advanceProgress(p, track, ax, az, bx, bz, t).progress;

  it('first start-line crossing only starts the race', () => {
    const p = cross(createProgress(), -1, -50, 1, -50);
    expect(p.started).toBe(true);
    expect(p.lap).toBe(0);
    expect(p.nextCp).toBe(1);
  });

  it('crossing the start line again without the other gates does not count a lap', () => {
    let p = cross(createProgress(), -1, -50, 1, -50);
    // drive backwards over the line and forwards again
    p = cross(p, 1, -50, -1, -50);
    p = cross(p, -1, -50, 1, -50);
    expect(p.lap).toBe(0);
    // skip gate 1, cross gate 2 directly (shortcut): ignored
    p = cross(p, 1, 50, -1, 50);
    expect(p.nextCp).toBe(1);
    expect(p.gatesPassed).toBe(1);
  });

  it('counts a lap only after all gates in order, and finishes after N laps', () => {
    let p = createProgress();
    let t = 0;
    const lap = () => {
      p = cross(p, -1, -50, 1, -50, (t += 1000));
      p = cross(p, 95, -1, 95, 1, (t += 1000));
      p = cross(p, 1, 50, -1, 50, (t += 1000));
      p = cross(p, -95, 1, -95, -1, (t += 1000));
    };
    lap(); // start + 3 gates
    expect(p.lap).toBe(0);
    lap(); // lap 1 completes on the first crossing
    expect(p.lap).toBe(1);
    lap();
    lap();
    expect(p.lap).toBe(3);
    expect(p.finished).toBe(true);
    // Lap 1 is timed from GO (t=0), so it includes the run-up to the start line.
    expect(p.lapTimesMs).toEqual([5000, 4000, 4000]);
    // nothing changes after finishing
    const after = cross(p, 95, -1, 95, 1);
    expect(after).toBe(p);
  });
});
