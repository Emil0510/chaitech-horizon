// Arcade car model (ADR-0004). Pure functions: the server and the client's prediction
// run exactly this code, so the same inputs give the same state on both sides.

import { CAR } from './constants';
import { clamp, clamp01, wrapAngle } from './math';
import { queryTrack, type Track } from './track';
import type { CarState, ControlInput, InputFrame } from './types';

export const NEUTRAL_INPUT: ControlInput = { throttle: 0, brake: 0, steer: 0 };

export function createCar(x: number, z: number, heading: number): CarState {
  return { x, z, heading, speed: 0, slip: 0 };
}

/**
 * Advance one car by `dt` seconds.
 * Without a track the car drives on an endless plane (handy for offline tests, B1).
 */
export function stepCar(state: CarState, input: ControlInput, dt: number, track?: Track): CarState {
  const throttle = clamp01(input.throttle);
  const brake = clamp01(input.brake);
  const steer = clamp(input.steer, -1, 1);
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
      const ratio = speed / CAR.maxSpeed;
      speed += CAR.accel * throttle * Math.max(0, 1 - ratio * ratio) * dt;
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

  // --- Steering: needs speed to turn, a bit less responsive at top speed ---
  const absSpeed = Math.abs(speed);
  const lowSpeedFactor = clamp(absSpeed / CAR.turnSpeedRef, 0, 1);
  const highSpeedFactor = 1 - CAR.highSpeedTurnFalloff * clamp(absSpeed / CAR.maxSpeed, 0, 1);
  // steer +1 = right = heading decreases; reversing flips steering like a real car.
  const yawRate = -steer * CAR.turnRate * lowSpeedFactor * highSpeedFactor * Math.sign(speed);
  heading = wrapAngle(heading + yawRate * dt);

  // --- Drift: turning converts some momentum into sideways slip, which grip removes ---
  slip += yawRate * speed * CAR.driftFactor * dt;
  slip /= 1 + CAR.grip * dt;
  if (Math.abs(slip) < 1e-4) slip = 0;

  // --- Integrate. forward = (sin h, cos h), right = (-cos h, sin h) ---
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  x += (sin * speed - cos * slip) * dt;
  z += (cos * speed + sin * slip) * dt;

  // --- Edge barrier: clamp back inside and lose speed ---
  if (track) {
    const q = queryTrack(track, x, z);
    const limit = track.barrierDist - CAR.radius;
    if (Math.abs(q.lateral) > limit) {
      const side = Math.sign(q.lateral);
      // right = (-tz, tx)
      x = q.px - q.tz * side * limit;
      z = q.pz + q.tx * side * limit;
      speed *= CAR.barrierSpeedKeep;
      slip = 0;
    }
  }

  return { x, z, heading, speed, slip };
}

/** Re-apply inputs on top of a state (client reconciliation: server state + unacked inputs). */
export function replayInputs(state: CarState, inputs: readonly ControlInput[], dt: number, track?: Track): CarState {
  let s = state;
  for (const input of inputs) s = stepCar(s, input, dt, track);
  return s;
}

/**
 * Car-car collisions: simple circle push-apart (no damage).
 * Deterministic: pairs are resolved in array order. Returns new states, input untouched.
 */
export function resolveCarCollisions(cars: readonly CarState[]): CarState[] {
  const out = cars.map((c) => ({ ...c }));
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
      // Velocity along the normal: only slow down if they are closing in.
      const va = Math.sin(a.heading) * a.speed;
      const vaz = Math.cos(a.heading) * a.speed;
      const vb = Math.sin(b.heading) * b.speed;
      const vbz = Math.cos(b.heading) * b.speed;
      const closing = (va - vb) * nx + (vaz - vbz) * nz;
      if (closing > 0) {
        a.speed *= CAR.collisionSpeedKeep;
        b.speed *= CAR.collisionSpeedKeep;
      }
    }
  }
  return out;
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
