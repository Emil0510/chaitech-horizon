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
