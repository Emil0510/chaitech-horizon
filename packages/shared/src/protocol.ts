// Socket.IO contract. Use these interfaces as generics on both sides:
//   server: new Server<ClientToServerEvents, ServerToClientEvents>()
//   client: io() as Socket<ServerToClientEvents, ClientToServerEvents>
// See docs/netcode.md for the flow.

import type { InputFrame, RaceEvent, RoomState, Snapshot, TrackInfo } from './types';

export const EV = {
  // client -> server
  hello: 'hello',
  ping: 'time:ping',
  tracksList: 'tracks:list',
  roomCreate: 'room:create',
  roomJoin: 'room:join',
  roomLeave: 'room:leave',
  roomStart: 'room:start',
  roomRestart: 'room:restart',
  roomSetTrack: 'room:setTrack',
  roomAddBot: 'room:addBot',
  roomRemoveBot: 'room:removeBot',
  input: 'input',
  // server -> client
  roomState: 'room:state',
  snapshot: 'snapshot',
  raceEvent: 'race:event',
} as const;

export type ErrorCode =
  | 'INVALID_NAME'
  | 'INVALID_CODE'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'NAME_TAKEN'
  | 'RACE_IN_PROGRESS'
  | 'ALREADY_IN_ROOM'
  | 'NOT_IN_ROOM'
  | 'NOT_HOST'
  | 'WRONG_PHASE'
  | 'UNKNOWN_TRACK'
  | 'NOT_ENOUGH_PLAYERS'
  | 'BAD_REQUEST';

export type Ack<T extends object = object> = ({ ok: true } & T) | { ok: false; error: ErrorCode; message: string };
export type AckFn<T extends object = object> = (res: Ack<T>) => void;

export interface HelloInfo {
  protocolVersion: number;
  serverTime: number;
  tickRate: number;
  snapshotRate: number;
}

export interface JoinInfo {
  code: string;
  /** Your player id (= your socket id). Find your car in snapshots with it. */
  playerId: string;
  room: RoomState;
}

export interface ClientToServerEvents {
  hello: (p: { protocolVersion: number }, ack: AckFn<HelloInfo>) => void;
  /** Clock sync / ping: server answers with its time. RTT = now - clientTime. */
  'time:ping': (clientTime: number, ack: (r: { clientTime: number; serverTime: number }) => void) => void;
  'tracks:list': (ack: (tracks: TrackInfo[]) => void) => void;
  'room:create': (p: { name: string; trackId?: string }, ack: AckFn<JoinInfo>) => void;
  'room:join': (p: { code: string; name: string }, ack: AckFn<JoinInfo>) => void;
  'room:leave': (ack?: AckFn) => void;
  /** Host only, lobby only. */
  'room:start': (ack?: AckFn) => void;
  /** Host only, finished phase only: back to the lobby. */
  'room:restart': (ack?: AckFn) => void;
  /** Host only, lobby only. */
  'room:setTrack': (p: { trackId: string }, ack?: AckFn) => void;
  /** Host only, lobby only. */
  'room:addBot': (ack?: AckFn) => void;
  'room:removeBot': (p: { playerId: string }, ack?: AckFn) => void;
  /** One frame or a batch (max INPUT_BATCH_MAX), seq strictly increasing. No ack. */
  input: (frames: InputFrame | InputFrame[]) => void;
}

export interface ServerToClientEvents {
  'room:state': (s: RoomState) => void;
  snapshot: (s: Snapshot) => void;
  'race:event': (e: RaceEvent) => void;
}
