// Simple bot driver: follow a look-ahead point on the centre line.
// Uses the same stepCar as players, so bots obey the same physics. Also used by headless tests.

import { CAR } from './constants';
import { clamp, headingFromDir, wrapAngle } from './math';
import { pointAtDistance, queryTrack, type Track } from './track';
import type { CarState, ControlInput } from './types';

export interface BotOptions {
  /** 0..1, scales top speed and look-ahead. */
  skill?: number;
  /** Lateral offset from the centre line, m (spreads bots across the road). */
  laneOffset?: number;
}

export function botInput(track: Track, car: CarState, opts: BotOptions = {}): ControlInput {
  const skill = clamp(opts.skill ?? 0.85, 0.1, 1);
  const lane = clamp(opts.laneOffset ?? 0, -track.halfWidth * 0.6, track.halfWidth * 0.6);
  const q = queryTrack(track, car.x, car.z);
  const lookAhead = 8 + Math.max(0, car.speed) * 0.55;
  const target = pointAtDistance(track, q.s + lookAhead);
  // right = (-tz, tx)
  const tx = target.x - target.tz * lane;
  const tz = target.z + target.tx * lane;
  const desired = headingFromDir(tx - car.x, tz - car.z);
  const diff = wrapAngle(desired - car.heading);
  // Positive diff = target is to the left = steer negative.
  const steer = clamp(-diff * 2.5, -1, 1);

  // Slow down for sharp corners further ahead.
  const far = pointAtDistance(track, q.s + 20 + Math.max(0, car.speed));
  const bend = Math.abs(wrapAngle(headingFromDir(far.tx, far.tz) - headingFromDir(q.tx, q.tz)));
  const targetSpeed = CAR.maxSpeed * skill * clamp(1.15 - bend * 0.9, 0.35, 1);
  let throttle = 1;
  let brake = 0;
  if (car.speed > targetSpeed + 2) {
    throttle = 0;
    brake = clamp((car.speed - targetSpeed) / 10, 0.2, 1);
  } else if (car.speed > targetSpeed) {
    throttle = 0.3;
  }
  return { throttle, brake, steer };
}
