// Crash damage: hits wear down body parts in the hit zone; worn-out parts come off as debris
// (see debris.ts), and accumulated damage makes the car slower, weaker and pull to one side.
// Server-authoritative: the server applies hits and sends `damage` in snapshots; clients
// use handlingFromDamage(damage) for prediction and hide detached parts on the car model.

import { DAMAGE } from './constants';
import { clamp } from './math';
import type { Handling } from './physics';
import type { CarState } from './types';

export type ImpactZone = 'front' | 'rear' | 'left' | 'right';
export const IMPACT_ZONES: readonly ImpactZone[] = ['front', 'rear', 'left', 'right'];

export type PartId =
  'frontBumper' | 'hood' | 'leftMirror' | 'rightMirror' | 'leftDoor' | 'rightDoor' | 'trunk' | 'rearBumper';

export interface PartDef {
  id: PartId;
  zone: ImpactZone;
  /** Damage this part absorbs before it comes off. */
  hp: number;
  /** Share of a hit in its zone that this part takes (outer parts take more). */
  exposure: number;
  /** Attach point in car-local metres: x = right, y = up, z = forward. Origin = car centre on the ground. */
  x: number;
  y: number;
  z: number;
  /** Box size of the loose piece [width (x), height (y), length (z)], m. */
  size: [number, number, number];
}

/**
 * Body parts that can come off, for a ~4.2 m x 1.8 m car. Indices are stable: `CarDamage.parts[i]`
 * is the health of CAR_PARTS[i]. Dev B: name the matching meshes in the car model after `id`.
 */
export const CAR_PARTS: readonly PartDef[] = [
  { id: 'frontBumper', zone: 'front', hp: 1, exposure: 1, x: 0, y: 0.35, z: 2.05, size: [1.8, 0.3, 0.25] },
  { id: 'hood', zone: 'front', hp: 1.6, exposure: 0.55, x: 0, y: 0.85, z: 1.3, size: [1.6, 0.06, 1.1] },
  { id: 'leftMirror', zone: 'left', hp: 0.35, exposure: 1, x: -0.98, y: 1.0, z: 0.55, size: [0.22, 0.12, 0.12] },
  { id: 'rightMirror', zone: 'right', hp: 0.35, exposure: 1, x: 0.98, y: 1.0, z: 0.55, size: [0.22, 0.12, 0.12] },
  { id: 'leftDoor', zone: 'left', hp: 2, exposure: 0.6, x: -0.9, y: 0.7, z: 0, size: [0.08, 0.8, 1.2] },
  { id: 'rightDoor', zone: 'right', hp: 2, exposure: 0.6, x: 0.9, y: 0.7, z: 0, size: [0.08, 0.8, 1.2] },
  { id: 'trunk', zone: 'rear', hp: 1.6, exposure: 0.55, x: 0, y: 0.9, z: -1.6, size: [1.5, 0.06, 0.8] },
  { id: 'rearBumper', zone: 'rear', hp: 1, exposure: 1, x: 0, y: 0.35, z: -2.05, size: [1.8, 0.3, 0.25] },
];

export const partIndex = (id: PartId): number => CAR_PARTS.findIndex((p) => p.id === id);

export interface CarDamage {
  /** Health per CAR_PARTS index, 1 = intact, 0 = came off. */
  parts: number[];
  /** Accumulated damage per zone [front, rear, left, right]; never decreases until repaired. */
  zones: [number, number, number, number];
}

export function createDamage(): CarDamage {
  return { parts: CAR_PARTS.map(() => 1), zones: [0, 0, 0, 0] };
}

export const isDetached = (d: CarDamage, i: number): boolean => (d.parts[i] ?? 1) <= 0;

/** 0..1 overall body condition for the HUD (1 = like new). */
export function carCondition(d: CarDamage): number {
  const total = d.zones.reduce((a, b) => a + b, 0);
  return clamp(1 - total / (DAMAGE.zoneDamageForMaxEffect * 2), 0, 1);
}

/** Damage dealt by an impact at `speed` m/s (along the hit normal). */
export function impactDamage(speed: number): number {
  return Math.max(0, speed - DAMAGE.minImpactSpeed) / DAMAGE.speedForFullDamage;
}

/**
 * Which side of the car a hit came from.
 * (dx, dz) = direction from the car centre towards the hit (world X/Z, need not be unit length).
 */
export function impactZone(car: CarState, dx: number, dz: number): ImpactZone {
  const sin = Math.sin(car.heading);
  const cos = Math.cos(car.heading);
  const fwd = dx * sin + dz * cos; // forward = (sin h, cos h)
  const right = dx * -cos + dz * sin; // right = (-cos h, sin h)
  if (Math.abs(fwd) >= Math.abs(right)) return fwd >= 0 ? 'front' : 'rear';
  return right >= 0 ? 'right' : 'left';
}

export interface ImpactResult {
  damage: CarDamage;
  /** Damage dealt (0 = below the threshold, nothing changed). */
  amount: number;
  /** CAR_PARTS indices that came off in this hit. */
  detached: number[];
}

/** Apply a hit to a zone. Pure: returns a new CarDamage. */
export function applyImpact(damage: CarDamage, zone: ImpactZone, speed: number): ImpactResult {
  const amount = impactDamage(speed);
  if (amount <= 0) return { damage, amount: 0, detached: [] };
  const zi = IMPACT_ZONES.indexOf(zone);
  const zones = [...damage.zones] as CarDamage['zones'];
  zones[zi]! += amount;
  const parts = [...damage.parts];
  const detached: number[] = [];
  CAR_PARTS.forEach((p, i) => {
    if (p.zone !== zone || parts[i]! <= 0) return;
    parts[i] = Math.max(0, parts[i]! - (amount * p.exposure) / p.hp);
    if (parts[i] === 0) detached.push(i);
  });
  return { damage: { parts, zones }, amount, detached };
}

/** Handling from damage: wrecked front = weaker engine, any damage = less grip, uneven sides = pulls. */
export function handlingFromDamage(d: CarDamage): Handling {
  const k = DAMAGE.zoneDamageForMaxEffect;
  const [front, rear, left, right] = d.zones.map((z) => clamp(z / k, 0, 1)) as [number, number, number, number];
  const total = clamp((front + rear + left + right) / 2, 0, 1);
  return {
    maxSpeedMul: 1 - (1 - DAMAGE.minMaxSpeedMul) * clamp(0.7 * front + 0.3 * total, 0, 1),
    accelMul: 1 - (1 - DAMAGE.minAccelMul) * clamp(0.6 * front + 0.2 * rear + 0.2 * total, 0, 1),
    gripMul: 1 - (1 - DAMAGE.minGripMul) * total,
    // Damage on the left bends the left side: the car pulls left (negative steer).
    steerBias: DAMAGE.maxSteerBias * (right - left),
  };
}
