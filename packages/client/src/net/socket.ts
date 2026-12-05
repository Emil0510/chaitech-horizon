import { io, type Socket } from 'socket.io-client';
import { EVENTS, SERVER_PORT } from '../shared-stub';

export type NetStatus = 'connecting' | 'online' | 'offline';

// Connect to the game server on the same host the page was loaded from (works on LAN too).
const url = `${location.protocol}//${location.hostname}:${SERVER_PORT}`;

export const socket: Socket = io(url, {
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
  // hello round-trip (A0/B0 integration check). Exact payload is up to Dev A's contract.
  socket.emit(EVENTS.hello, { client: 'chaitech-client' }, (reply: unknown) => {
    console.log('[net] hello ack', reply);
  });
});

socket.on(EVENTS.hello, (payload: unknown) => {
  console.log('[net] hello from server', payload);
});

socket.on('disconnect', () => setStatus('offline'));
socket.on('connect_error', () => setStatus('offline'));
