// TEMPORARY contract stub (Dev B, B0).
// Mirrors docs/netcode.md until Dev A pushes @chaitech/shared in A0.
// When A0 lands: replace imports of './shared-stub' with '@chaitech/shared' and delete this folder.

export const EVENTS = {
  hello: 'hello',
  roomCreate: 'room:create',
  roomJoin: 'room:join',
  roomStart: 'room:start',
  roomState: 'room:state',
  input: 'input',
  snapshot: 'snapshot',
  raceEvent: 'race:event',
} as const;

export interface InputFrame {
  seq: number;
  throttle: number; // 0..1
  steer: number; // -1..1
  brake: number; // 0..1
}

export interface CarState {
  id: string;
  x: number;
  z: number;
  heading: number; // radians
  speed: number;
  /** sideways velocity (drift), + = sliding right. CONTRACT REQUEST to Dev A: needed for prediction. */
  lateral: number;
  lap: number;
  cp: number;
}

export interface Snapshot {
  tick: number;
  lastAckSeq: number;
  cars: CarState[];
}

export type RoomPhase = 'lobby' | 'countdown' | 'racing' | 'finished';

export interface RoomState {
  code: string;
  phase: RoomPhase;
  hostId: string;
  players: { id: string; name: string; slot: number }[];
}

export const SERVER_PORT = 3000;

// ---- Track schema (B2). Dev A: please mirror this in shared/src/track.ts. ----

export interface Vec2 {
  x: number;
  z: number;
}

export interface TrackDef {
  id: string;
  name: string;
  /** full road width in world units (1 unit = 1 m) */
  width: number;
  /** default lap count */
  laps: number;
  /**
   * Closed loop of Catmull-Rom control points in driving order. Do not repeat the first point.
   * waypoints[0] is the start/finish line; cars drive towards waypoints[1].
   */
  waypoints: Vec2[];
  /** Checkpoint gates as waypoint indices, strictly increasing, first = 0 (start/finish). */
  checkpoints: number[];
  /** Start grid: slots placed behind the start line. */
  grid: {
    /** distance of the first row behind the line */
    firstRowOffset: number;
    /** distance between rows */
    rowSpacing: number;
    /** sideways offset of each column from the centre line (2 columns) */
    columnOffset: number;
  };
}

// Coordinate convention (agreed, ADR-0003):
//   heading 0 faces +z; forward = (sin h, cos h); render with mesh.rotation.y = heading.
//   steer +1 = turn right = heading DECREASES (right of +z is -x when y is up).
