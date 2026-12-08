// Arcade car model (ADR-0004). Pure functions: the server and the client's prediction
// run exactly this code, so the same inputs give the same state on both sides.

import { CAR } from './constants';
import { clamp, clamp01, wrapAngle } from './math';
import { queryTrack, type Track } from './track';
import type { CarState, ControlInput, InputFrame } from './types';

export const NEUTRAL_INPUT: ControlInput = { throttle: 0, brake: 0, steer: 0 };

/**
 * How well the car drives. 1 = undamaged. Derived from damage (see damage.ts: handlingFromDamage).
 * Client prediction must use the same handling as the server: build it from the car's `damage` in snapshots.
 */
export interface Handling {
  maxSpeedMul: number;
  accelMul: number;
  gripMul: number;
  /** Added to steering input: bent suspension pulls the car to one side (negative = left). */
  steerBias: number;
}

export const FULL_HANDLING: Handling = Object.freeze({ maxSpeedMul: 1, accelMul: 1, gripMul: 1, steerBias: 0 });

export function createCar(x: number, z: number, heading: number): CarState {
  return { x, z, heading, speed: 0, slip: 0 };
}

/** A barrier hit during one step. */
export interface WallHit {
  /** Unit normal pointing from the car towards the barrier (world X/Z). */
  nx: number;
  nz: number;
  /** Velocity into the barrier just before the hit, m/s (> 0). */
  speed: number;
  /** Contact point. */
  x: number;
  z: number;
}

/**
 * Advance one car by `dt` seconds.
 * Without a track the car drives on an endless plane (handy for offline tests, B1).
 */
export function stepCar(
  state: CarState,
  input: ControlInput,
  dt: number,
  track?: Track,
  handling: Handling = FULL_HANDLING,
): CarState {
  return stepCarDetailed(state, input, dt, track, handling).state;
}

/** Same as stepCar, but also reports a barrier hit (the server uses it for damage). */
export function stepCarDetailed(
  state: CarState,
  input: ControlInput,
  dt: number,
  track?: Track,
  handling: Handling = FULL_HANDLING,
): { state: CarState; wall: WallHit | null } {
  const throttle = clamp01(input.throttle);
  const brake = clamp01(input.brake);
  const steer = clamp(input.steer + handling.steerBias, -1, 1);
  const maxSpeed = CAR.maxSpeed * handling.maxSpeedMul;
  const accel = CAR.accel * handling.accelMul;
  const grip = CAR.grip * handling.gripMul;
  let { x, z, heading, speed, slip } = state;

  // --- Surface (before moving) ---
  let onGrass = false;
  if (track) {
    const q = queryTrack(track, x, z);
    onGrass = Math.abs(q.lateral) > track.halfWidth;
  }

  // --- Longitudinal ---
  if (throttle > 0) {
    if (speed >= 0) {
      const ratio = speed / maxSpeed;
      speed += accel * throttle * Math.max(0, 1 - ratio * ratio) * dt;
    } else {
      // Throttle while reversing acts as a brake.
      speed = Math.min(0, speed + CAR.brakeDecel * throttle * dt);
    }
  }
  if (brake > 0) {
    if (speed > 0) {
      speed = Math.max(0, speed - CAR.brakeDecel * brake * dt);
    } else if (throttle === 0) {
      speed = Math.max(-CAR.maxReverseSpeed, speed - CAR.reverseAccel * brake * dt);
    }
  }
  speed -= speed * CAR.drag * dt;
  if (onGrass) speed -= speed * CAR.offTrackDrag * dt;
  if (throttle === 0 && brake === 0) {
    const roll = CAR.rollingResistance * dt;
    speed = Math.abs(speed) <= roll ? 0 : speed - Math.sign(speed) * roll;
  }
  // A damaged car that was faster than its new top speed slows down to it.
  if (speed > maxSpeed) speed = Math.max(maxSpeed, speed - CAR.brakeDecel * 0.5 * dt);

  // --- Steering: needs speed to turn, a bit less responsive at top speed ---
  const absSpeed = Math.abs(speed);
  const lowSpeedFactor = clamp(absSpeed / CAR.turnSpeedRef, 0, 1);
  const highSpeedFactor = 1 - CAR.highSpeedTurnFalloff * clamp(absSpeed / CAR.maxSpeed, 0, 1);
  // steer +1 = right = heading decreases; reversing flips steering like a real car.
  const yawRate = -steer * CAR.turnRate * lowSpeedFactor * highSpeedFactor * Math.sign(speed);
  heading = wrapAngle(heading + yawRate * dt);

  // --- Drift: turning converts some momentum into sideways slip, which grip removes ---
  slip += yawRate * speed * CAR.driftFactor * dt;
  slip /= 1 + grip * dt;
  if (Math.abs(slip) < 1e-4) slip = 0;

  // --- Integrate. forward = (sin h, cos h), right = (-cos h, sin h) ---
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  const vx = sin * speed - cos * slip;
  const vz = cos * speed + sin * slip;
  x += vx * dt;
  z += vz * dt;

  // --- Edge barrier: clamp back inside and lose speed ---
  let wall: WallHit | null = null;
  if (track) {
    const q = queryTrack(track, x, z);
    const limit = track.barrierDist - CAR.radius;
    if (Math.abs(q.lateral) > limit) {
      const side = Math.sign(q.lateral);
      // right = (-tz, tx); outward normal = right * side
      const nx = -q.tz * side;
      const nz = q.tx * side;
      x = q.px + nx * limit;
      z = q.pz + nz * limit;
      const into = vx * nx + vz * nz;
      if (into > 0) wall = { nx, nz, speed: into, x: x + nx * CAR.radius, z: z + nz * CAR.radius };
      speed *= CAR.barrierSpeedKeep;
      slip = 0;
    }
  }

  return { state: { x, z, heading, speed, slip }, wall };
}

/** Re-apply inputs on top of a state (client reconciliation: server state + unacked inputs). */
export function replayInputs(
  state: CarState,
  inputs: readonly ControlInput[],
  dt: number,
  track?: Track,
  handling: Handling = FULL_HANDLING,
): CarState {
  let s = state;
  for (const input of inputs) s = stepCar(s, input, dt, track, handling);
  return s;
}

/** A car-car hit, for damage. Indices refer to the array given to collideCars. */
export interface CarImpact {
  a: number;
  b: number;
  /** Unit normal from car a towards car b. */
  nx: number;
  nz: number;
  /** Closing speed along the normal, m/s (> 0). */
  speed: number;
  /** Contact point. */
  x: number;
  z: number;
}

/**
 * Car-car collisions: circle push-apart.
 * Deterministic: pairs are resolved in array order. Returns new states, input untouched,
 * plus every hit where the cars were closing in (for damage).
 */
export function collideCars(cars: readonly CarState[]): { cars: CarState[]; impacts: CarImpact[] } {
  const out = cars.map((c) => ({ ...c }));
  const impacts: CarImpact[] = [];
  const minDist = CAR.radius * 2;
  for (let i = 0; i < out.length; i++) {
    for (let j = i + 1; j < out.length; j++) {
      const a = out[i]!;
      const b = out[j]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d >= minDist) continue;
      // Exactly on top of each other: push apart along a fixed axis.
      const nx = d < 1e-6 ? 1 : dx / d;
      const nz = d < 1e-6 ? 0 : dz / d;
      const push = (minDist - d) / 2;
      a.x -= nx * push;
      a.z -= nz * push;
      b.x += nx * push;
      b.z += nz * push;
      // Velocity along the normal (incl. drift): only a hit if they are closing in.
      const avx = Math.sin(a.heading) * a.speed - Math.cos(a.heading) * a.slip;
      const avz = Math.cos(a.heading) * a.speed + Math.sin(a.heading) * a.slip;
      const bvx = Math.sin(b.heading) * b.speed - Math.cos(b.heading) * b.slip;
      const bvz = Math.cos(b.heading) * b.speed + Math.sin(b.heading) * b.slip;
      const closing = (avx - bvx) * nx + (avz - bvz) * nz;
      if (closing > 0) {
        a.speed *= CAR.collisionSpeedKeep;
        b.speed *= CAR.collisionSpeedKeep;
        impacts.push({ a: i, b: j, nx, nz, speed: closing, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
      }
    }
  }
  return { cars: out, impacts };
}

/** Collisions without impact info. */
export function resolveCarCollisions(cars: readonly CarState[]): CarState[] {
  return collideCars(cars).cars;
}

/** Validate + clamp an untrusted input frame. Returns null if it is unusable. */
export function sanitizeInput(raw: unknown): InputFrame | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const { seq, throttle, brake, steer } = r;
  if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 1) return null;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  return {
    seq,
    throttle: clamp01(num(throttle)),
    brake: clamp01(num(brake)),
    steer: clamp(num(steer), -1, 1),
  };
}
