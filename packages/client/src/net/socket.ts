import { io, type Socket } from 'socket.io-client';
import {
  EV,
  PROTOCOL_VERSION,
  SERVER_PORT,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@chaitech/shared';

export type NetStatus = 'connecting' | 'online' | 'offline';

// Connect to the game server on the same host the page was loaded from (works on LAN too).
const url = `${location.protocol}//${location.hostname}:${SERVER_PORT}`;

export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(url, {
  transports: ['websocket'],
  reconnectionDelayMax: 5000,
});

const listeners = new Set<(s: NetStatus) => void>();
let status: NetStatus = 'connecting';

function setStatus(s: NetStatus) {
  status = s;
  listeners.forEach((fn) => fn(s));
}

export function onNetStatus(fn: (s: NetStatus) => void) {
  listeners.add(fn);
  fn(status);
  return () => listeners.delete(fn);
}

socket.on('connect', () => {
  setStatus('online');
  // hello round-trip (A0/B0 integration check): protocol version must match the server's.
  socket.emit(EV.hello, { protocolVersion: PROTOCOL_VERSION }, (res) => {
    if (res.ok) console.log('[net] hello ack', res);
    else console.warn('[net] hello rejected:', res.error, res.message);
  });
});

socket.on('disconnect', () => setStatus('offline'));
socket.on('connect_error', () => setStatus('offline'));
