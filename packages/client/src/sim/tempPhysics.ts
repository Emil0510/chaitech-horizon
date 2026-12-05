// TEMPORARY local car physics so B1 can drive offline before Dev A's A1 `stepCar` lands.
// Same signature as the contract: stepCar(state, input, dt, track).
// When @chaitech/shared ships stepCar, delete this file and import it from there.
// Feel notes for Dev A are in docs/plans/dev-b.md (B1).

import type { CarState, InputFrame } from '../shared-stub';
import { queryTrack, type Track } from '../track/geometry';

export const CAR = {
  maxSpeed: 40, // m/s (~144 km/h)
  maxReverse: 10,
  accel: 18,
  brake: 35,
  reverseAccel: 10,
  drag: 0.35, // linear, per second
  rolling: 1.5, // m/s^2
  offTrackDrag: 1.6,
  turnRate: 2.3, // rad/s at full lock
  turnFullSpeed: 8, // speed where full turn rate is reached
  turnHighSpeedFalloff: 0.4, // turn rate * (1 - this) at max speed
  grip: 8, // lateral velocity damping, per second
  offTrackGrip: 4,
  barrierMargin: 6, // grass width between road edge and barrier
  carRadius: 1.2,
  barrierImpactLoss: 0.6,
} as const;

const towardZero = (v: number, amount: number) =>
  v > 0 ? Math.max(0, v - amount) : Math.min(0, v + amount);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function stepCar(state: CarState, input: InputFrame, dt: number, track: Track): CarState {
  const throttle = clamp(input.throttle || 0, 0, 1);
  const brake = clamp(input.brake || 0, 0, 1);
  const steer = clamp(input.steer || 0, -1, 1);

  const off = queryTrack(track, state.x, state.z).dist > track.halfWidth;

  // Longitudinal: the pedal against the direction of travel brakes, the other drives.
  let v = state.speed;
  if (v > 0) {
    v += CAR.accel * throttle * dt;
    v = towardZero(v, CAR.brake * brake * dt);
  } else if (v < 0) {
    v -= CAR.reverseAccel * brake * dt;
    v = towardZero(v, CAR.brake * throttle * dt);
  } else {
    v += (CAR.accel * throttle - CAR.reverseAccel * brake) * dt;
  }
  v -= v * (CAR.drag + (off ? CAR.offTrackDrag : 0)) * dt;
  v = towardZero(v, CAR.rolling * dt);
  v = clamp(v, -CAR.maxReverse, CAR.maxSpeed);

  // Steering: needs speed to turn, a bit less agile at top speed.
  const sp = Math.abs(v);
  const factor =
    Math.min(1, sp / CAR.turnFullSpeed) * (1 - CAR.turnHighSpeedFalloff * Math.min(1, sp / CAR.maxSpeed));
  const dHeading = -steer * CAR.turnRate * factor * Math.sign(v) * dt;

  // Velocity in world space, then re-express in the rotated car frame -> lateral slide (drift).
  let fx = Math.sin(state.heading);
  let fz = Math.cos(state.heading);
  const vx = fx * v - fz * state.lateral; // right = (-fz, fx)
  const vz = fz * v + fx * state.lateral;
  const heading = state.heading + dHeading;
  fx = Math.sin(heading);
  fz = Math.cos(heading);
  let speed = vx * fx + vz * fz;
  let lateral = vx * -fz + vz * fx;
  lateral *= Math.max(0, 1 - (off ? CAR.offTrackGrip : CAR.grip) * dt);

  let x = state.x + (fx * speed - fz * lateral) * dt;
  let z = state.z + (fz * speed + fx * lateral) * dt;

  // Barrier: keep the car inside road + grass margin, kill speed into the wall.
  const q = queryTrack(track, x, z);
  const limit = track.halfWidth + CAR.barrierMargin - CAR.carRadius;
  if (q.dist > limit) {
    const side = Math.sign(q.offset);
    const nx = -q.tz * side; // outward normal (right vector * side)
    const nz = q.tx * side;
    x = q.x + nx * limit;
    z = q.z + nz * limit;
    let wx = fx * speed - fz * lateral;
    let wz = fz * speed + fx * lateral;
    const into = wx * nx + wz * nz;
    if (into > 0) {
      const mag = Math.hypot(wx, wz) || 1;
      wx -= nx * into;
      wz -= nz * into;
      const keep = 1 - CAR.barrierImpactLoss * (into / mag);
      wx *= keep;
      wz *= keep;
      speed = wx * fx + wz * fz;
      lateral = wx * -fz + wz * fx;
    }
  }

  return { ...state, x, z, heading, speed, lateral };
}
