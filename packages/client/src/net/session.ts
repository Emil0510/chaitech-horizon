import {
  EV,
  type Ack,
  type JoinInfo,
  type InputFrame,
  type RaceEvent,
  type RaceResult,
  type RoomState,
  type Snapshot,
} from '@chaitech/shared';
import { socket } from './socket';

// Room session: wraps the socket events for create/join/lobby/race and keeps the latest state.
// Screens subscribe; the online race reads snapshots from here.

type Fn<T> = (v: T) => void;
const roomListeners = new Set<Fn<RoomState | undefined>>();
const eventListeners = new Set<Fn<RaceEvent>>();
const snapListeners = new Set<Fn<Snapshot>>();

export const session = {
  playerId: '' as string,
  room: undefined as RoomState | undefined,
  results: undefined as RaceResult[] | undefined,
  get isHost() {
    return !!this.room && this.room.hostId === this.playerId;
  },
};

export function onRoom(fn: Fn<RoomState | undefined>) {
  roomListeners.add(fn);
  return () => void roomListeners.delete(fn);
}
export function onRaceEvent(fn: Fn<RaceEvent>) {
  eventListeners.add(fn);
  return () => void eventListeners.delete(fn);
}
export function onSnapshot(fn: Fn<Snapshot>) {
  snapListeners.add(fn);
  return () => void snapListeners.delete(fn);
}

function setRoom(r: RoomState | undefined) {
  session.room = r;
  roomListeners.forEach((f) => f(r));
}

socket.on(EV.roomState, (s) => {
  if (s.phase === 'lobby') session.results = undefined;
  setRoom(s);
});
socket.on(EV.snapshot, (s) => snapListeners.forEach((f) => f(s)));
socket.on(EV.raceEvent, (e) => {
  if (e.type === 'results') session.results = e.results;
  eventListeners.forEach((f) => f(e));
});
socket.on('disconnect', () => {
  session.playerId = '';
  session.results = undefined;
  setRoom(undefined);
});

function enter(res: Ack<JoinInfo>): string | undefined {
  if (!res.ok) return res.message;
  session.playerId = res.playerId;
  session.results = undefined;
  setRoom(res.room);
  return undefined;
}

/** Resolves to an error message, or undefined on success. */
function request<T extends object>(send: (ack: (r: Ack<T>) => void) => void): Promise<Ack<T>> {
  return new Promise((resolve) => {
    const go = () => {
      const t = setTimeout(() => resolve({ ok: false, error: 'BAD_REQUEST', message: 'Server did not answer.' }), 5000);
      send((r) => {
        clearTimeout(t);
        resolve(r);
      });
    };
    if (socket.connected) return go();
    // page just loaded: give the socket a moment to connect before giving up
    const wait = setTimeout(() => {
      socket.off('connect', onConnect);
      resolve({ ok: false, error: 'BAD_REQUEST', message: 'Server is offline. Is it running?' });
    }, 3000);
    const onConnect = () => {
      clearTimeout(wait);
      go();
    };
    socket.once('connect', onConnect);
  });
}

export async function createRoom(name: string, trackId?: string) {
  return enter(await request<JoinInfo>((ack) => socket.emit(EV.roomCreate, { name, trackId }, ack)));
}
export async function joinRoom(code: string, name: string) {
  return enter(await request<JoinInfo>((ack) => socket.emit(EV.roomJoin, { code, name }, ack)));
}
async function simple(send: (ack: (r: Ack) => void) => void) {
  const r = await request(send);
  return r.ok ? undefined : r.message;
}
export const startRace = () => simple((ack) => socket.emit(EV.roomStart, ack));
export const restartRoom = () => simple((ack) => socket.emit(EV.roomRestart, ack));
export const addBot = () => simple((ack) => socket.emit(EV.roomAddBot, ack));
export const removeBot = (playerId: string) => simple((ack) => socket.emit(EV.roomRemoveBot, { playerId }, ack));
export const setTrack = (trackId: string) => simple((ack) => socket.emit(EV.roomSetTrack, { trackId }, ack));

export function leaveRoom() {
  if (socket.connected) socket.emit(EV.roomLeave);
  session.results = undefined;
  setRoom(undefined);
}

export function sendInput(frames: InputFrame[]) {
  if (frames.length && socket.connected) socket.emit(EV.input, frames.length === 1 ? frames[0]! : frames);
}
