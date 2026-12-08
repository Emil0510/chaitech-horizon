// Loose car parts (bumper, hood, ...) that fell off in a crash.
// Real falling: they keep the car's momentum, get knocked outward and up, tumble, hit the
// ground, bounce, slide with friction, tip over to lie flat and come to rest. They vanish
// DEBRIS.lifetimeMs (15 s) after coming off (clients fade out over the last DEBRIS.fadeMs).
//
// The server only decides WHEN and HOW a piece comes off (race:event 'part-detached' carries
// the start state). Every client runs this same deterministic stepDebris from that start
// state, so all players see the piece land in the same place. Pieces are visual only: cars
// drive through them.
//
// Rendering (Three.js): mesh.position.set(x, y, z); mesh.rotation.set(pitch, yaw, roll, 'YXZ');
// box size = part size (CAR_PARTS[i].size); opacity = debrisOpacity(d).

import { DEBRIS } from './constants';
import { CAR_PARTS, type PartId } from './damage';
import { wrapAngle } from './math';
import { queryTrack, type Track } from './track';
import type { CarState } from './types';

export interface Debris {
  id: string;
  part: PartId;
  /** Centre of the piece, m. y is height above the ground. */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Euler angles, order 'YXZ': yaw about Y, pitch about local X, roll about local Z. */
  yaw: number;
  pitch: number;
  roll: number;
  /** Angular velocities, rad/s. */
  wYaw: number;
  wPitch: number;
  wRoll: number;
  /** Half extents of the box (from the part size). */
  hx: number;
  hy: number;
  hz: number;
  /** ms since the piece came off. */
  ageMs: number;
  /** True once it lies still (no more simulation needed). */
  resting: boolean;
}

/** Small deterministic PRNG (mulberry32) so a seed gives the same piece everywhere. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A part coming off `car`. (hitNx, hitNz) = direction from the car towards the hit (unit).
 * The piece starts where it was mounted, with the car's velocity minus what the hit absorbed,
 * plus a kick away from the hit and upwards, and a random tumble.
 */
export function createDebris(
  car: CarState,
  partIdx: number,
  hitNx: number,
  hitNz: number,
  seed: number,
  id: string,
): Debris {
  const part = CAR_PARTS[partIdx]!;
  const r = rng(seed);
  const sin = Math.sin(car.heading);
  const cos = Math.cos(car.heading);
  // local -> world: right = (-cos, sin), forward = (sin, cos)
  const x = car.x + -cos * part.x + sin * part.z;
  const z = car.z + sin * part.x + cos * part.z;
  // Car velocity (incl. drift) at the moment of the crash.
  const cvx = sin * car.speed - cos * car.slip;
  const cvz = cos * car.speed + sin * car.slip;
  // The piece keeps most of the car's momentum; the hit knocks it back away from the obstacle,
  // the outward direction of its mounting point and a bit sideways.
  const keep = 0.55 + r() * 0.25;
  const kick = 2 + r() * 3;
  const sideJitter = (r() - 0.5) * 3;
  return {
    id,
    part: part.id,
    x,
    y: part.y,
    z,
    vx: cvx * keep - hitNx * kick + -hitNz * sideJitter,
    vy: 1.5 + r() * 3,
    vz: cvz * keep - hitNz * kick + hitNx * sideJitter,
    yaw: car.heading,
    pitch: 0,
    roll: 0,
    wYaw: (r() - 0.5) * 8,
    wPitch: (r() - 0.5) * 14,
    wRoll: (r() - 0.5) * 14,
    hx: part.size[0] / 2,
    hy: part.size[1] / 2,
    hz: part.size[2] / 2,
    ageMs: 0,
    resting: false,
  };
}

/** Half height of the rotated box: how far its lowest corner is below the centre. */
function halfHeight(hx: number, hy: number, hz: number, pitch: number, roll: number): number {
  // Y row of Rx(pitch) * Rz(roll) (yaw does not change the vertical extent)
  const cp = Math.cos(pitch);
  return Math.abs(cp * Math.sin(roll)) * hx + Math.abs(cp * Math.cos(roll)) * hy + Math.abs(Math.sin(pitch)) * hz;
}

const QUARTER = Math.PI / 2;

/** The flat orientation (pitch/roll multiples of 90°) closest to the current one with the lowest centre. */
function restingAngles(d: Debris): { pitch: number; roll: number } {
  let best = { pitch: d.pitch, roll: d.roll };
  let bestH = Infinity;
  let bestDist = Infinity;
  for (const p of [Math.floor(d.pitch / QUARTER), Math.ceil(d.pitch / QUARTER)]) {
    for (const r of [Math.floor(d.roll / QUARTER), Math.ceil(d.roll / QUARTER)]) {
      const pitch = p * QUARTER;
      const roll = r * QUARTER;
      const h = halfHeight(d.hx, d.hy, d.hz, pitch, roll);
      const dist = Math.abs(pitch - d.pitch) + Math.abs(roll - d.roll);
      if (h < bestH - 1e-6 || (Math.abs(h - bestH) <= 1e-6 && dist < bestDist)) {
        best = { pitch, roll };
        bestH = h;
        bestDist = dist;
      }
    }
  }
  return best;
}

/** Advance one piece by dt seconds. Pure. */
export function stepDebris(d: Debris, dt: number, track?: Track): Debris {
  const n: Debris = { ...d, ageMs: d.ageMs + dt * 1000 };
  if (n.resting) return n;

  // --- Air ---
  n.vy -= DEBRIS.gravity * dt;
  const drag = 1 - DEBRIS.airDrag * dt;
  n.vx *= drag;
  n.vz *= drag;
  n.x += n.vx * dt;
  n.y += n.vy * dt;
  n.z += n.vz * dt;
  n.yaw = wrapAngle(n.yaw + n.wYaw * dt);
  n.pitch = wrapAngle(n.pitch + n.wPitch * dt);
  n.roll = wrapAngle(n.roll + n.wRoll * dt);

  // --- Ground (y = 0) ---
  const h = halfHeight(n.hx, n.hy, n.hz, n.pitch, n.roll);
  const onGround = n.y - h <= 0.001;
  if (onGround) {
    n.y = h;
    if (n.vy < 0) {
      const impact = -n.vy;
      n.vy = impact > 0.6 ? impact * DEBRIS.restitution : 0;
      // A hard landing kills some spin and some sliding speed (impulse friction).
      const loss = Math.min(0.5, impact * 0.08);
      n.vx *= 1 - loss;
      n.vz *= 1 - loss;
      n.wPitch *= 0.6;
      n.wRoll *= 0.6;
      n.wYaw *= 0.75;
    }
    const f = Math.max(0, 1 - DEBRIS.groundFriction * dt);
    n.vx *= f;
    n.vz *= f;
    const s = Math.max(0, 1 - DEBRIS.groundSpinDamping * dt);
    n.wYaw *= s;
    n.wPitch *= s;
    n.wRoll *= s;
    // Gravity tips the piece over onto its flattest side.
    const target = restingAngles(n);
    const settle = Math.min(1, 6 * dt);
    n.pitch += (target.pitch - n.pitch) * settle;
    n.roll += (target.roll - n.roll) * settle;
    n.y = Math.max(n.y, halfHeight(n.hx, n.hy, n.hz, n.pitch, n.roll));

    const speed = Math.hypot(n.vx, n.vy, n.vz);
    const spin = Math.abs(n.wYaw) + Math.abs(n.wPitch) + Math.abs(n.wRoll);
    const flat = Math.abs(target.pitch - n.pitch) + Math.abs(target.roll - n.roll) < 0.01;
    if (speed < DEBRIS.restSpeed && spin < DEBRIS.restSpin && flat) {
      n.vx = n.vy = n.vz = 0;
      n.wYaw = n.wPitch = n.wRoll = 0;
      n.pitch = target.pitch;
      n.roll = target.roll;
      n.y = halfHeight(n.hx, n.hy, n.hz, n.pitch, n.roll);
      n.resting = true;
    }
  }

  // --- Track barrier: pieces bounce off it like cars stop at it ---
  if (track) {
    const q = queryTrack(track, n.x, n.z);
    const limit = track.barrierDist - Math.max(n.hx, n.hz) * 0.5;
    if (Math.abs(q.lateral) > limit) {
      const side = Math.sign(q.lateral);
      const nx = -q.tz * side;
      const nz = q.tx * side;
      n.x = q.px + nx * limit;
      n.z = q.pz + nz * limit;
      const into = n.vx * nx + n.vz * nz;
      if (into > 0) {
        n.vx -= (1 + 0.3) * into * nx;
        n.vz -= (1 + 0.3) * into * nz;
      }
    }
  }
  return n;
}

/** Fast-forward a piece (e.g. a client that receives the event late, or joins mid-race). */
export function advanceDebris(d: Debris, ms: number, dt: number, track?: Track): Debris {
  let s = d;
  for (let t = 0; t < ms; t += dt * 1000) s = stepDebris(s, dt, track);
  return s;
}

export const isDebrisExpired = (d: Debris): boolean => d.ageMs >= DEBRIS.lifetimeMs;

/** 1 while fresh, fading to 0 over the last DEBRIS.fadeMs of its life. */
export function debrisOpacity(d: Debris): number {
  const left = DEBRIS.lifetimeMs - d.ageMs;
  if (left <= 0) return 0;
  return left >= DEBRIS.fadeMs ? 1 : left / DEBRIS.fadeMs;
}
