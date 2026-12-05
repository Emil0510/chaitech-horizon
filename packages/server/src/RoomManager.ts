// Creates/joins rooms by 4-letter code and maps players (socket ids) to rooms.

import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  normalizeRoomCode,
  sanitizeName,
  type Ack,
  type JoinInfo,
} from '@chaitech/shared';
import { log } from './log';
import { Room, type PlayerConn } from './Room';
import type { TrackRegistry } from './tracks';

export class RoomManager {
  readonly rooms = new Map<string, Room>();
  private playerRoom = new Map<string, string>();

  constructor(
    private readonly tracks: TrackRegistry,
    private readonly random: () => number = Math.random,
    private readonly now: () => number = Date.now,
  ) {}

  private newCode(): string {
    for (;;) {
      let code = '';
      for (let i = 0; i < ROOM_CODE_LENGTH; i++)
        code += ROOM_CODE_ALPHABET[Math.floor(this.random() * ROOM_CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
  }

  roomOf(playerId: string): Room | undefined {
    const code = this.playerRoom.get(playerId);
    return code ? this.rooms.get(code) : undefined;
  }

  create(playerId: string, rawName: unknown, conn: PlayerConn, trackId?: unknown): Ack<JoinInfo> {
    if (this.playerRoom.has(playerId)) return { ok: false, error: 'ALREADY_IN_ROOM', message: 'Leave your room first' };
    const name = sanitizeName(rawName);
    if (!name) return { ok: false, error: 'INVALID_NAME', message: 'Enter a name' };
    let track = this.tracks.get(this.tracks.defaultId)!;
    if (trackId !== undefined) {
      const t = typeof trackId === 'string' ? this.tracks.get(trackId) : undefined;
      if (!t) return { ok: false, error: 'UNKNOWN_TRACK', message: 'Unknown track' };
      track = t;
    }
    const code = this.newCode();
    const room = new Room(code, track, this.tracks, this.now);
    this.rooms.set(code, room);
    const res = room.addPlayer(playerId, name, conn);
    if (!res.ok) {
      this.rooms.delete(code);
      return res;
    }
    this.playerRoom.set(playerId, code);
    log.info(`room ${code} created by "${name}" (track ${track.id}); rooms: ${this.rooms.size}`);
    return { ok: true, code, playerId, room: room.getState() };
  }

  join(playerId: string, rawCode: unknown, rawName: unknown, conn: PlayerConn): Ack<JoinInfo> {
    if (this.playerRoom.has(playerId)) return { ok: false, error: 'ALREADY_IN_ROOM', message: 'Leave your room first' };
    const code = normalizeRoomCode(rawCode);
    if (!code) return { ok: false, error: 'INVALID_CODE', message: `Room codes are ${ROOM_CODE_LENGTH} letters` };
    const name = sanitizeName(rawName);
    if (!name) return { ok: false, error: 'INVALID_NAME', message: 'Enter a name' };
    const room = this.rooms.get(code);
    if (!room) return { ok: false, error: 'ROOM_NOT_FOUND', message: `Room ${code} not found` };
    const res = room.addPlayer(playerId, name, conn);
    if (!res.ok) return res;
    this.playerRoom.set(playerId, code);
    log.info(`"${name}" joined room ${code} (${room.players.size} players)`);
    return { ok: true, code, playerId, room: room.getState() };
  }

  /** Leave or disconnect. Closes the room when no humans are left. */
  leave(playerId: string): boolean {
    const code = this.playerRoom.get(playerId);
    if (!code) return false;
    this.playerRoom.delete(playerId);
    const room = this.rooms.get(code);
    if (!room) return true;
    const empty = room.removePlayer(playerId);
    if (empty) {
      for (const id of room.players.keys()) this.playerRoom.delete(id);
      this.rooms.delete(code);
      log.info(`room ${code} closed; rooms: ${this.rooms.size}`);
    }
    return true;
  }

  stepAll(): void {
    for (const room of this.rooms.values()) room.step();
  }

  get playerCount(): number {
    let n = 0;
    for (const r of this.rooms.values()) n += r.players.size;
    return n;
  }
}
