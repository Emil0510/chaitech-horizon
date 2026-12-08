// Core data types shared by server and client.
//
// Coordinate convention (matches Three.js with Y up):
// - The simulation lives on the X/Z ground plane.
// - `heading` is in radians. Forward = (sin(heading), cos(heading)) in (x, z),
//   so a mesh whose model faces +Z can use `mesh.rotation.y = heading`.
// - Steering +1 = turn right = heading decreases.

import type { CarDamage, ImpactZone } from './damage';
import type { Debris } from './debris';

/** One sampled input. Sent by the client once per client tick (60 Hz), possibly batched. */
export interface InputFrame {
  /** Monotonically increasing per client, starts at 1. */
  seq: number;
  /** 0..1 */
  throttle: number;
  /** 0..1 (brake, then reverse when stopped) */
  brake: number;
  /** -1 (left) .. +1 (right) */
  steer: number;
}

/** Input without sequence number (what `stepCar` needs). */
export type ControlInput = Omit<InputFrame, 'seq'>;

/** Full physical state of one car: everything `stepCar` reads and writes. */
export interface CarState {
  x: number;
  z: number;
  heading: number;
  /** Forward speed along heading, m/s (negative = reversing). */
  speed: number;
  /** Sideways velocity along the car's right vector, m/s (drift). */
  slip: number;
}

export type RoomPhase = 'lobby' | 'countdown' | 'racing' | 'finished';

/** Lap/checkpoint progress of one car (server-authoritative). */
export interface RaceProgress {
  /** Completed laps. */
  lap: number;
  /** Index of the next checkpoint gate to cross (0 = start/finish line). */
  nextCp: number;
  /** True once the car crossed the start line for the first time. */
  started: boolean;
  /** Total gates crossed (monotonic; used for ranking). */
  gatesPassed: number;
  finished: boolean;
  /** Race time (ms since GO) at finish, else null. */
  finishTimeMs: number | null;
  lapTimesMs: number[];
  /** Race time at which the current lap started. */
  lapStartMs: number;
}

export interface CarSnapshot extends CarState {
  id: string;
  /** Completed laps. */
  lap: number;
  /** Next checkpoint index. */
  cp: number;
  /** 1-based race position. */
  place: number;
  finished: boolean;
  /**
   * Crash damage. Hide parts with damage.parts[i] <= 0 (CAR_PARTS[i]) on the car model; dent/deform
   * the rest by (1 - health). Prediction: stepCar(..., handlingFromDamage(damage)).
   */
  damage: CarDamage;
  /** 0..1 overall body condition for the HUD (1 = like new). */
  condition: number;
}

/** Sent by the server at SNAPSHOT_RATE to each player. */
export interface Snapshot {
  /** Server tick of the room. */
  tick: number;
  /** Server wall clock (Date.now()) when the snapshot was built. */
  serverTime: number;
  phase: RoomPhase;
  /** ms since GO (0 before the race). */
  raceTimeMs: number;
  /** Last input seq of THIS receiving player the server has applied (for reconciliation). */
  lastAckSeq: number;
  cars: CarSnapshot[];
}

export interface PlayerInfo {
  id: string;
  name: string;
  /** 0..MAX_PLAYERS-1, stable for the room's lifetime: use it for car colour and grid slot. */
  slot: number;
  isBot: boolean;
  isHost: boolean;
}

export interface TrackInfo {
  id: string;
  name: string;
}

/** Lobby/room metadata. Sent on every change. */
export interface RoomState {
  code: string;
  hostId: string;
  phase: RoomPhase;
  trackId: string;
  laps: number;
  players: PlayerInfo[];
  tracks: TrackInfo[];
}

export interface RaceResult {
  id: string;
  name: string;
  place: number;
  finished: boolean;
  /** null = did not finish (timeout or left). */
  totalTimeMs: number | null;
  bestLapMs: number | null;
  lapTimesMs: number[];
}

export type RaceEvent =
  /** 3, 2, 1 during the countdown. Inputs are locked. */
  | { type: 'countdown'; value: number }
  | { type: 'go' }
  | { type: 'lap'; playerId: string; lap: number; lapTimeMs: number }
  | { type: 'finish'; playerId: string; place: number; totalTimeMs: number }
  /** First car finished: the race ends for everybody in `endsInMs`. */
  | { type: 'timeout-started'; endsInMs: number }
  | { type: 'results'; results: RaceResult[] }
  | { type: 'player-left'; playerId: string; name: string }
  /**
   * A hit that did damage (for sound, camera shake, sparks at x/z).
   * `with` = the other car's id, or null for the barrier. severity = damage dealt (1 ~ tears off a bumper).
   */
  | {
      type: 'crash';
      playerId: string;
      with: string | null;
      zone: ImpactZone;
      speed: number;
      severity: number;
      x: number;
      z: number;
    }
  /**
   * A body part came off. Spawn a loose piece from `debris` and run stepDebris on it every TICK_DT;
   * it falls, bounces, comes to rest and disappears after DEBRIS.lifetimeMs (15 s).
   * `raceTimeMs` = when it came off (fast-forward with advanceDebris if the event arrives late).
   */
  | { type: 'part-detached'; playerId: string; debris: Debris; raceTimeMs: number };
