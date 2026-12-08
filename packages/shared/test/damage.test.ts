import { describe, expect, it } from 'vitest';
import {
  CAR,
  CAR_PARTS,
  DAMAGE,
  FULL_HANDLING,
  TEST_OVAL,
  TICK_DT,
  applyImpact,
  buildTrack,
  carCondition,
  collideCars,
  createCar,
  createDamage,
  handlingFromDamage,
  impactZone,
  isDetached,
  partIndex,
  stepCar,
  stepCarDetailed,
  type CarState,
} from '../src';

const FRONT_BUMPER = partIndex('frontBumper');
const HOOD = partIndex('hood');
const LEFT_MIRROR = partIndex('leftMirror');

describe('impactZone', () => {
  it('maps hit directions to the car sides (heading 0 faces +Z, right is -X)', () => {
    const car = createCar(0, 0, 0);
    expect(impactZone(car, 0, 1)).toBe('front');
    expect(impactZone(car, 0, -1)).toBe('rear');
    expect(impactZone(car, -1, 0)).toBe('right');
    expect(impactZone(car, 1, 0)).toBe('left');
    const east = createCar(0, 0, Math.PI / 2); // facing +X
    expect(impactZone(east, 1, 0)).toBe('front');
    expect(impactZone(east, 0, 1)).toBe('right');
  });
});

describe('applyImpact', () => {
  it('ignores light bumps below the threshold', () => {
    const d = createDamage();
    const r = applyImpact(d, 'front', DAMAGE.minImpactSpeed);
    expect(r.amount).toBe(0);
    expect(r.damage).toBe(d);
  });

  it('a hard head-on hit tears off the front bumper and dents the hood', () => {
    const r = applyImpact(createDamage(), 'front', DAMAGE.minImpactSpeed + DAMAGE.speedForFullDamage);
    expect(r.amount).toBeCloseTo(1, 9);
    expect(r.detached).toEqual([FRONT_BUMPER]);
    expect(isDetached(r.damage, FRONT_BUMPER)).toBe(true);
    expect(r.damage.parts[HOOD]).toBeCloseTo(1 - 0.55 / 1.6, 9);
    // other zones untouched
    expect(r.damage.parts[partIndex('rearBumper')]).toBe(1);
    expect(r.damage.zones).toEqual([1, 0, 0, 0]);
  });

  it('mirrors come off from a moderate side swipe', () => {
    const r = applyImpact(createDamage(), 'left', 11);
    expect(r.detached).toEqual([LEFT_MIRROR]);
  });

  it('every crash makes the car worse; parts come off once', () => {
    let d = createDamage();
    const seen = new Set<number>();
    let prevCondition = carCondition(d);
    let prevSpeed = handlingFromDamage(d).maxSpeedMul;
    for (let i = 0; i < 6; i++) {
      const r = applyImpact(d, 'front', 15);
      d = r.damage;
      for (const idx of r.detached) {
        expect(seen.has(idx)).toBe(false);
        seen.add(idx);
      }
      expect(carCondition(d)).toBeLessThan(prevCondition);
      expect(handlingFromDamage(d).maxSpeedMul).toBeLessThanOrEqual(prevSpeed);
      prevCondition = carCondition(d);
      prevSpeed = handlingFromDamage(d).maxSpeedMul;
    }
    expect([...seen].sort()).toEqual([FRONT_BUMPER, HOOD].sort());
  });

  it('does not mutate the input damage', () => {
    const d = createDamage();
    applyImpact(d, 'rear', 30);
    expect(d).toEqual(createDamage());
  });
});

describe('handlingFromDamage', () => {
  it('undamaged = full handling', () => {
    expect(handlingFromDamage(createDamage())).toEqual(FULL_HANDLING);
  });

  it('wrecked car is slower, weaker, less grippy but still drivable', () => {
    let d = createDamage();
    for (const z of ['front', 'rear', 'left', 'right'] as const)
      for (let i = 0; i < 5; i++) d = applyImpact(d, z, 40).damage;
    const h = handlingFromDamage(d);
    expect(h.maxSpeedMul).toBeCloseTo(DAMAGE.minMaxSpeedMul, 6);
    expect(h.accelMul).toBeCloseTo(DAMAGE.minAccelMul, 6);
    expect(h.gripMul).toBeCloseTo(DAMAGE.minGripMul, 6);
    expect(h.steerBias).toBeCloseTo(0, 9); // both sides equally bent
    expect(carCondition(d)).toBe(0);
    expect(CAR_PARTS.every((_, i) => isDetached(d, i))).toBe(true);
  });

  it('left-side damage pulls the car left', () => {
    const d = applyImpact(createDamage(), 'left', 30).damage;
    expect(handlingFromDamage(d).steerBias).toBeLessThan(0);
  });
});

describe('damaged driving', () => {
  const drive = (h = FULL_HANDLING, steer = 0, n = 60 * 20) => {
    let s = createCar(0, 0, 0);
    for (let i = 0; i < n; i++) s = stepCar(s, { throttle: 1, brake: 0, steer }, TICK_DT, undefined, h);
    return s;
  };

  it('a front-wrecked car has a lower top speed', () => {
    let d = createDamage();
    for (let i = 0; i < 4; i++) d = applyImpact(d, 'front', 30).damage;
    const healthy = drive();
    const wrecked = drive(handlingFromDamage(d));
    expect(wrecked.speed).toBeLessThan(healthy.speed * 0.8);
    expect(wrecked.speed).toBeLessThanOrEqual(CAR.maxSpeed * handlingFromDamage(d).maxSpeedMul + 1e-9);
  });

  it('a bent car drifts off line with the wheel straight', () => {
    const bent = drive(handlingFromDamage(applyImpact(createDamage(), 'left', 40).damage), 0, 120);
    expect(bent.heading).toBeGreaterThan(0.05); // pulls left = heading increases
  });
});

describe('impact detection', () => {
  const track = buildTrack(TEST_OVAL);

  it('stepCarDetailed reports a barrier hit with its speed and normal', () => {
    // On the bottom straight (z = -50, track runs +X), drive straight south into the outer barrier.
    let s: CarState = { ...createCar(0, -60, Math.PI), speed: 30 };
    let hit = null;
    for (let i = 0; i < 120 && !hit; i++) {
      const r = stepCarDetailed(s, { throttle: 1, brake: 0, steer: 0 }, TICK_DT, track);
      s = r.state;
      hit = r.wall;
    }
    expect(hit).not.toBeNull();
    expect(hit!.speed).toBeGreaterThan(20);
    expect(hit!.nz).toBeCloseTo(-1, 3); // barrier is south (-Z) of the car
    expect(impactZone(s, hit!.nx, hit!.nz)).toBe('front');
  });

  it('normal driving reports no wall hit', () => {
    const r = stepCarDetailed(
      { ...createCar(0, -50, Math.PI / 2), speed: 30 },
      { throttle: 1, brake: 0, steer: 0 },
      TICK_DT,
      track,
    );
    expect(r.wall).toBeNull();
  });

  it('collideCars reports head-on impacts with the closing speed', () => {
    const a: CarState = { ...createCar(0, 0, Math.PI / 2), speed: 20 };
    const b: CarState = { ...createCar(2, 0, -Math.PI / 2), speed: 20 };
    const { impacts } = collideCars([a, b]);
    expect(impacts).toHaveLength(1);
    expect(impacts[0]).toMatchObject({ a: 0, b: 1, nx: 1, nz: 0 });
    expect(impacts[0]!.speed).toBeCloseTo(40, 6);
    expect(impactZone(a, 1, 0)).toBe('front');
    expect(impactZone(b, -1, 0)).toBe('front');
  });

  it('cars moving apart are not an impact', () => {
    const a: CarState = { ...createCar(0, 0, -Math.PI / 2), speed: 5 };
    const b: CarState = { ...createCar(2, 0, Math.PI / 2), speed: 5 };
    expect(collideCars([a, b]).impacts).toHaveLength(0);
  });
});
