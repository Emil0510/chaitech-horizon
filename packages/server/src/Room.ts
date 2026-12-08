// One race room: lobby -> countdown -> racing -> finished (-> lobby on restart).
// Owns the authoritative simulation. Knows nothing about Socket.IO: it talks to players
// through `PlayerConn`, so it can be unit-tested and stepped by hand.

import {
  COUNTDOWN_SECONDS,
  DAMAGE,
  EV,
  FULL_HANDLING,
  FINISH_TIMEOUT_MS,
  INPUT_BATCH_MAX,
  INPUT_BURST,
  INPUT_CATCHUP_THRESHOLD,
  INPUT_MAX_STEPS_PER_TICK,
  INPUT_QUEUE_MAX,
  INPUT_RATE_LIMIT,
  MAX_PLAYERS,
  MIN_PLAYERS_TO_START,
  TICK_DT,
  TICK_MS,
  TICK_RATE,
  TICKS_PER_SNAPSHOT,
  advanceProgress,
  applyImpact,
  botInput,
  carCondition,
  collideCars,
  createCar,
  createDamage,
  createDebris,
  createProgress,
  handlingFromDamage,
  impactZone,
  rankCars,
  sanitizeInput,
  stepCarDetailed,
  type Ack,
  type CarDamage,
  type CarSnapshot,
  type CarState,
  type ErrorCode,
  type Handling,
  type InputFrame,
  type RaceEvent,
  type RaceProgress,
  type RaceResult,
  type RoomPhase,
  type RoomState,
  type Snapshot,
  type Track,
  type WallHit,
} from '@chaitech/shared';
import type { TrackRegistry } from './tracks';

export interface PlayerConn {
  emit(event: string, payload: unknown, lossy?: boolean): void;
}

export interface Player {
  id: string;
  name: string;
  slot: number;
  isBot: boolean;
  conn: PlayerConn | null;
  car: CarState;
  progress: RaceProgress;
  /** Received, not yet applied input frames, ordered by seq. */
  queue: InputFrame[];
  /** Highest seq accepted into the queue. */
  lastQueuedSeq: number;
  /** Highest seq applied (or discarded) by the server: sent back in snapshots. */
  lastAckSeq: number;
  /** Input rate limit token bucket. */
  tokens: number;
  tokensAt: number;
  botLane: number;
  botSkill: number;
  damage: CarDamage;
  /** Derived from damage; cached because stepCar needs it every step. */
  handling: Handling;
  /** Hit source ('wall' or other car id) -> tick until which new hits from it are ignored. */
  hitCooldown: Map<string, number>;
}

export type Result = Ack;
const fail = (error: ErrorCode, message: string): Result => ({ ok: false, error, message });
const OK: Result = { ok: true };

const COUNTDOWN_TICKS = COUNTDOWN_SECONDS * TICK_RATE;
const FINISH_TIMEOUT_TICKS = Math.round((FINISH_TIMEOUT_MS / 1000) * TICK_RATE);
const HIT_COOLDOWN_TICKS = Math.round((DAMAGE.impactCooldownMs / 1000) * TICK_RATE);

export class Room {
  phase: RoomPhase = 'lobby';
  hostId = '';
  track: Track;
  readonly players = new Map<string, Player>();
  tick = 0;
  private phaseStartTick = 0;
  private raceStartTick = 0;
  private firstFinishTick: number | null = null;
  private finishCount = 0;
  results: RaceResult[] | null = null;
  private botCounter = 0;

  constructor(
    readonly code: string,
    track: Track,
    private readonly tracks: TrackRegistry,
    private readonly now: () => number = Date.now,
  ) {
    this.track = track;
  }

  // --- Queries -----------------------------------------------------------------

  get humanCount(): number {
    let n = 0;
    for (const p of this.players.values()) if (!p.isBot) n++;
    return n;
  }

  get raceTimeMs(): number {
    return this.phase === 'racing' || this.phase === 'finished' ? (this.tick - this.raceStartTick) * TICK_MS : 0;
  }

  private sortedPlayers(): Player[] {
    return [...this.players.values()].sort((a, b) => a.slot - b.slot);
  }

  getState(): RoomState {
    return {
      code: this.code,
      hostId: this.hostId,
      phase: this.phase,
      trackId: this.track.id,
      laps: this.track.laps,
      players: this.sortedPlayers().map((p) => ({
        id: p.id,
        name: p.name,
        slot: p.slot,
        isBot: p.isBot,
        isHost: p.id === this.hostId,
      })),
      tracks: this.tracks.list(),
    };
  }

  // --- Membership --------------------------------------------------------------

  addPlayer(id: string, name: string, conn: PlayerConn | null, isBot = false): Result {
    if (this.phase !== 'lobby') return fail('RACE_IN_PROGRESS', 'The race has already started');
    if (this.players.size >= MAX_PLAYERS) return fail('ROOM_FULL', `Room is full (max ${MAX_PLAYERS})`);
    const lower = name.toLocaleLowerCase();
    for (const p of this.players.values())
      if (p.name.toLocaleLowerCase() === lower) return fail('NAME_TAKEN', 'That name is taken in this room');
    let slot = 0;
    const used = new Set([...this.players.values()].map((p) => p.slot));
    while (used.has(slot)) slot++;
    const g = this.track.grid[slot]!;
    this.players.set(id, {
      id,
      name,
      slot,
      isBot,
      conn,
      car: createCar(g.x, g.z, g.heading),
      progress: createProgress(),
      queue: [],
      lastQueuedSeq: 0,
      lastAckSeq: 0,
      tokens: INPUT_BURST,
      tokensAt: this.now(),
      botLane: ((slot % 3) - 1) * 2,
      botSkill: 0.8 + 0.05 * slot,
      damage: createDamage(),
      handling: FULL_HANDLING,
      hitCooldown: new Map(),
    });
    if (!this.hostId && !isBot) this.hostId = id;
    this.broadcastState();
    return OK;
  }

  /** Remove a player. Returns true if no humans are left (caller should close the room). */
  removePlayer(id: string): boolean {
    const p = this.players.get(id);
    if (!p) return this.humanCount === 0;
    this.players.delete(id);
    if (this.humanCount === 0) return true;
    if (this.hostId === id) {
      // Host migration: lowest slot human.
      const next = this.sortedPlayers().find((q) => !q.isBot);
      this.hostId = next?.id ?? '';
    }
    if (this.phase !== 'lobby') this.broadcastEvent({ type: 'player-left', playerId: id, name: p.name });
    if (this.phase === 'racing') this.checkRaceEnd();
    this.broadcastState();
    return false;
  }

  addBot(byId: string): Result {
    const err = this.requireHost(byId, 'lobby');
    if (err) return err;
    let name: string;
    do name = `Bot ${++this.botCounter}`;
    while ([...this.players.values()].some((p) => p.name === name));
    return this.addPlayer(`bot-${this.code}-${this.botCounter}`, name, null, true);
  }

  removeBot(byId: string, botId: string): Result {
    const err = this.requireHost(byId, 'lobby');
    if (err) return err;
    const bot = this.players.get(botId);
    if (!bot?.isBot) return fail('BAD_REQUEST', 'No such bot');
    this.removePlayer(botId);
    return OK;
  }

  setTrack(byId: string, trackId: string): Result {
    const err = this.requireHost(byId, 'lobby');
    if (err) return err;
    const t = this.tracks.get(trackId);
    if (!t) return fail('UNKNOWN_TRACK', 'Unknown track');
    this.track = t;
    this.resetCars();
    this.broadcastState();
    return OK;
  }

  // --- Race flow ---------------------------------------------------------------

  start(byId: string): Result {
    const err = this.requireHost(byId, 'lobby');
    if (err) return err;
    if (this.players.size < MIN_PLAYERS_TO_START) return fail('NOT_ENOUGH_PLAYERS', 'Not enough players');
    this.resetCars();
    this.phase = 'countdown';
    this.phaseStartTick = this.tick;
    this.broadcastState();
    this.broadcastEvent({ type: 'countdown', value: COUNTDOWN_SECONDS });
    return OK;
  }

  restart(byId: string): Result {
    const err = this.requireHost(byId, 'finished');
    if (err) return err;
    this.phase = 'lobby';
    this.results = null;
    this.resetCars();
    this.broadcastState();
    return OK;
  }

  private requireHost(byId: string, phase: RoomPhase): Result | null {
    if (byId !== this.hostId) return fail('NOT_HOST', 'Only the host can do that');
    if (this.phase !== phase) return fail('WRONG_PHASE', `Only possible in the ${phase} phase`);
    return null;
  }

  private resetCars(): void {
    for (const p of this.players.values()) {
      const g = this.track.grid[p.slot]!;
      p.car = createCar(g.x, g.z, g.heading);
      p.progress = createProgress();
      // Every race starts with a repaired car.
      p.damage = createDamage();
      p.handling = FULL_HANDLING;
      p.hitCooldown.clear();
      this.ackAll(p);
    }
    this.firstFinishTick = null;
    this.finishCount = 0;
  }

  // --- Input -------------------------------------------------------------------

  handleInput(id: string, raw: unknown): void {
    const p = this.players.get(id);
    if (!p || p.isBot) return;
    const frames = Array.isArray(raw) ? raw.slice(0, INPUT_BATCH_MAX) : [raw];
    const now = this.now();
    p.tokens = Math.min(INPUT_BURST, p.tokens + ((now - p.tokensAt) / 1000) * INPUT_RATE_LIMIT);
    p.tokensAt = now;
    for (const r of frames) {
      if (p.tokens < 1) break; // rate limited: drop the rest
      p.tokens--;
      const f = sanitizeInput(r);
      if (!f || f.seq <= p.lastQueuedSeq) continue; // invalid, duplicate or out of order
      p.queue.push(f);
      p.lastQueuedSeq = f.seq;
    }
    if (p.queue.length > INPUT_QUEUE_MAX) {
      const dropped = p.queue.splice(0, p.queue.length - INPUT_QUEUE_MAX);
      p.lastAckSeq = dropped[dropped.length - 1]!.seq;
    }
  }

  /** Discard queued input (not racing): ack it so the client stops replaying it. */
  private ackAll(p: Player): void {
    if (p.queue.length) p.queue.length = 0;
    p.lastAckSeq = p.lastQueuedSeq;
  }

  // --- Tick --------------------------------------------------------------------

  step(): void {
    this.tick++;
    switch (this.phase) {
      case 'lobby':
      case 'finished':
        for (const p of this.players.values()) this.ackAll(p);
        break;
      case 'countdown': {
        for (const p of this.players.values()) this.ackAll(p);
        const elapsed = this.tick - this.phaseStartTick;
        if (elapsed >= COUNTDOWN_TICKS) {
          this.phase = 'racing';
          this.raceStartTick = this.tick;
          this.broadcastState();
          this.broadcastEvent({ type: 'go' });
        } else if (elapsed % TICK_RATE === 0) {
          this.broadcastEvent({ type: 'countdown', value: COUNTDOWN_SECONDS - elapsed / TICK_RATE });
        }
        break;
      }
      case 'racing':
        this.simulate();
        break;
    }
    if (this.tick % TICKS_PER_SNAPSHOT === 0) this.sendSnapshots();
  }

  private simulate(): void {
    const players = this.sortedPlayers();
    const before = players.map((p) => ({ x: p.car.x, z: p.car.z }));
    const walls = new Map<Player, WallHit>();
    const drive = (p: Player, input: Parameters<typeof stepCarDetailed>[1]) => {
      const r = stepCarDetailed(p.car, input, TICK_DT, this.track, p.handling);
      p.car = r.state;
      const prev = walls.get(p);
      if (r.wall && (!prev || r.wall.speed > prev.speed)) walls.set(p, r.wall);
    };

    for (const p of players) {
      if (p.isBot) {
        const input = p.progress.finished
          ? { throttle: 0, brake: 0.5, steer: 0 }
          : botInput(this.track, p.car, { skill: p.botSkill, laneOffset: p.botLane });
        drive(p, input);
        continue;
      }
      // Input-driven: one queued frame = one physics step, exactly like the client's
      // prediction. No input this tick = no step (no guessing, so no false corrections).
      // If the client got ahead (burst after a lag spike), catch up with extra steps.
      const q = p.queue.length;
      if (q === 0) continue;
      const steps = Math.min(
        INPUT_MAX_STEPS_PER_TICK,
        q > INPUT_CATCHUP_THRESHOLD ? q - INPUT_CATCHUP_THRESHOLD + 1 : 1,
      );
      for (let i = 0; i < steps; i++) {
        const f = p.queue.shift()!;
        drive(p, f);
        p.lastAckSeq = f.seq;
      }
    }

    // --- Crashes: barrier hits and car-car hits damage the car ---
    for (const [p, w] of walls) this.applyHit(p, null, w.nx, w.nz, w.speed, w.x, w.z);
    if (players.length > 1) {
      const { cars, impacts } = collideCars(players.map((p) => p.car));
      players.forEach((p, i) => (p.car = cars[i]!));
      for (const hit of impacts) {
        const a = players[hit.a]!;
        const b = players[hit.b]!;
        // Both cars take the full closing speed, each on the side facing the other.
        this.applyHit(a, b.id, hit.nx, hit.nz, hit.speed, hit.x, hit.z);
        this.applyHit(b, a.id, -hit.nx, -hit.nz, hit.speed, hit.x, hit.z);
      }
    }

    const t = this.raceTimeMs;
    players.forEach((p, i) => {
      const a = before[i]!;
      const r = advanceProgress(p.progress, this.track, a.x, a.z, p.car.x, p.car.z, t);
      p.progress = r.progress;
      for (const e of r.events) {
        if (e.type === 'lap') this.broadcastEvent({ type: 'lap', playerId: p.id, lap: e.lap, lapTimeMs: e.lapTimeMs });
        else if (e.type === 'finish') {
          this.finishCount++;
          this.broadcastEvent({ type: 'finish', playerId: p.id, place: this.finishCount, totalTimeMs: e.totalTimeMs });
          if (this.firstFinishTick === null) {
            this.firstFinishTick = this.tick;
            if (players.some((q) => !q.progress.finished))
              this.broadcastEvent({ type: 'timeout-started', endsInMs: FINISH_TIMEOUT_MS });
          }
        }
      }
    });

    this.checkRaceEnd();
  }

  /**
   * Damage `p` from a hit. (dirX, dirZ) = unit direction from the car towards the hit.
   * `other` = the other car's id, or null for the barrier.
   */
  private applyHit(p: Player, other: string | null, dirX: number, dirZ: number, speed: number, x: number, z: number) {
    const source = other ?? 'wall';
    if ((p.hitCooldown.get(source) ?? 0) > this.tick) return;
    const zone = impactZone(p.car, dirX, dirZ);
    const res = applyImpact(p.damage, zone, speed);
    if (res.amount <= 0) return;
    p.hitCooldown.set(source, this.tick + HIT_COOLDOWN_TICKS);
    p.damage = res.damage;
    p.handling = handlingFromDamage(p.damage);
    this.broadcastEvent({
      type: 'crash',
      playerId: p.id,
      with: other,
      zone,
      speed,
      severity: res.amount,
      x,
      z,
    });
    const t = this.raceTimeMs;
    for (const idx of res.detached) {
      const seed =
        (Math.imul(this.tick, 73856093) ^ Math.imul(p.slot + 1, 19349663) ^ Math.imul(idx + 1, 83492791)) >>> 0;
      const debris = createDebris(p.car, idx, dirX, dirZ, seed, `${this.tick}-${p.slot}-${idx}`);
      this.broadcastEvent({ type: 'part-detached', playerId: p.id, debris, raceTimeMs: t });
    }
  }

  private checkRaceEnd(): void {
    if (this.phase !== 'racing') return;
    const all = [...this.players.values()];
    const allDone = all.length > 0 && all.every((p) => p.progress.finished);
    const timedOut = this.firstFinishTick !== null && this.tick - this.firstFinishTick >= FINISH_TIMEOUT_TICKS;
    if (allDone || timedOut) this.endRace();
  }

  private endRace(): void {
    this.phase = 'finished';
    const order = this.rank();
    this.results = order.map((id, i) => {
      const p = this.players.get(id)!;
      const laps = p.progress.lapTimesMs;
      return {
        id,
        name: p.name,
        place: i + 1,
        finished: p.progress.finished,
        totalTimeMs: p.progress.finishTimeMs,
        bestLapMs: laps.length ? Math.min(...laps) : null,
        lapTimesMs: [...laps],
      };
    });
    this.broadcastState();
    this.broadcastEvent({ type: 'results', results: this.results });
    this.sendSnapshots();
  }

  private rank(): string[] {
    return rankCars(
      this.track,
      [...this.players.values()].map((p) => ({ id: p.id, progress: p.progress, x: p.car.x, z: p.car.z })),
    );
  }

  // --- Output ------------------------------------------------------------------

  buildCars(): CarSnapshot[] {
    const players = this.sortedPlayers();
    const places = new Map<string, number>();
    if (this.phase === 'racing' || this.phase === 'finished') this.rank().forEach((id, i) => places.set(id, i + 1));
    else players.forEach((p, i) => places.set(p.id, i + 1));
    return players.map((p) => ({
      id: p.id,
      x: p.car.x,
      z: p.car.z,
      heading: p.car.heading,
      speed: p.car.speed,
      slip: p.car.slip,
      lap: p.progress.lap,
      cp: p.progress.nextCp,
      place: places.get(p.id)!,
      finished: p.progress.finished,
      damage: { parts: [...p.damage.parts], zones: [...p.damage.zones] as CarDamage['zones'] },
      condition: carCondition(p.damage),
    }));
  }

  private sendSnapshots(): void {
    const cars = this.buildCars();
    const base = { tick: this.tick, serverTime: this.now(), phase: this.phase, raceTimeMs: this.raceTimeMs, cars };
    for (const p of this.players.values()) {
      if (!p.conn) continue;
      const snap: Snapshot = { ...base, lastAckSeq: p.lastAckSeq };
      p.conn.emit(EV.snapshot, snap, true);
    }
  }

  broadcastState(): void {
    const s = this.getState();
    for (const p of this.players.values()) p.conn?.emit(EV.roomState, s);
  }

  private broadcastEvent(e: RaceEvent): void {
    for (const p of this.players.values()) p.conn?.emit(EV.raceEvent, e);
  }
}
