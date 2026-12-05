import {
  CAR,
  INPUT_BATCH_MAX,
  INTERPOLATION_DELAY_MS,
  TICK_DT,
  isWrongWay,
  queryTrack,
  stepCar,
  surfaceAt,
  type CarSnapshot,
  type CarState,
  type InputFrame,
  type RoomState,
  type Snapshot,
  type Track,
} from '@chaitech/shared';
import type { GameScene } from '../render/scene';
import { CarMesh } from '../render/car';
import { ChaseCamera } from '../render/chaseCamera';
import { KeyboardInput } from '../input/keyboard';
import { onSnapshot, sendInput, session } from '../net/session';
import { DEFAULT_CAR } from '../render/carModels';

// Networked race: own car is predicted with the shared physics and reconciled against the
// server's authoritative state (replaying unacknowledged inputs); other cars are interpolated
// ~100 ms in the past between snapshots.

export interface OnlineHud {
  speedKmh: number;
  offTrack: boolean;
  wrongWay: boolean;
  lap: number;
  laps: number;
  place: number;
  players: number;
  raceTimeMs: number;
  finished: boolean;
}

interface Buffered {
  at: number;
  cars: CarSnapshot[];
}

const MAX_PENDING = 240;

function lerpAngle(a: number, b: number, t: number) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}

export class OnlineRace {
  private input = new KeyboardInput();
  private cam: ChaseCamera;
  private meshes = new Map<string, CarMesh>();
  private buffer: Buffered[] = [];
  private pending: InputFrame[] = [];
  private prev?: CarState;
  private curr?: CarState;
  private last?: Snapshot;
  private lastInput: InputFrame = { seq: 0, throttle: 0, steer: 0, brake: 0 };
  private acc = 0;
  private unsub?: () => void;

  constructor(
    private scene: GameScene,
    private track: Track,
    private room: () => RoomState | undefined,
    private onHud: (h: OnlineHud) => void,
    private ownCarId: string,
  ) {
    this.cam = new ChaseCamera(scene.camera);
  }

  start() {
    this.input.attach();
    this.cam.reset();
    this.unsub = onSnapshot((s) => this.onSnapshot(s));
    this.scene.onFrame = (dt) => this.frame(dt);
  }

  stop() {
    this.unsub?.();
    this.scene.onFrame = undefined;
    this.input.detach();
    for (const m of this.meshes.values()) this.scene.scene.remove(m.root);
    this.meshes.clear();
  }

  private mesh(id: string) {
    let m = this.meshes.get(id);
    if (!m) {
      const slot = this.room()?.players.find((p) => p.id === id)?.slot ?? 0;
      m = new CarMesh(slot, id === session.playerId ? this.ownCarId : DEFAULT_CAR);
      this.scene.scene.add(m.root);
      this.meshes.set(id, m);
    }
    return m;
  }

  private onSnapshot(s: Snapshot) {
    this.last = s;
    this.buffer.push({ at: performance.now(), cars: s.cars });
    if (this.buffer.length > 40) this.buffer.shift();

    const own = s.cars.find((c) => c.id === session.playerId);
    if (!own) return;
    let state: CarState = { x: own.x, z: own.z, heading: own.heading, speed: own.speed, slip: own.slip };
    if (s.phase === 'racing' && !own.finished) {
      // reconcile: drop acknowledged inputs, replay the rest on top of the server state
      this.pending = this.pending.filter((f) => f.seq > s.lastAckSeq);
      for (const f of this.pending) state = stepCar(state, f, TICK_DT, this.track);
    } else {
      this.pending = [];
    }
    if (!this.curr) this.prev = state;
    this.curr = state;
  }

  private frame(dt: number) {
    const s = this.last;
    const racing = s?.phase === 'racing';
    const own = s?.cars.find((c) => c.id === session.playerId);

    // fixed-step local prediction + input upload
    this.acc = Math.min(this.acc + dt, 0.25);
    const out: InputFrame[] = [];
    while (this.acc >= TICK_DT) {
      this.acc -= TICK_DT;
      this.lastInput = this.input.sample(TICK_DT);
      if (racing && this.curr && own && !own.finished) {
        this.prev = this.curr;
        this.curr = stepCar(this.curr, this.lastInput, TICK_DT, this.track);
        this.pending.push(this.lastInput);
        if (this.pending.length > MAX_PENDING) this.pending.shift();
        out.push(this.lastInput);
      }
    }
    for (let i = 0; i < out.length; i += INPUT_BATCH_MAX) sendInput(out.slice(i, i + INPUT_BATCH_MAX));

    // own car
    let x = 0;
    let z = 0;
    let heading = 0;
    if (this.curr) {
      const p = this.prev ?? this.curr;
      const t = racing ? this.acc / TICK_DT : 1;
      x = p.x + (this.curr.x - p.x) * t;
      z = p.z + (this.curr.z - p.z) * t;
      heading = lerpAngle(p.heading, this.curr.heading, t);
      const m = this.mesh(session.playerId);
      m.root.position.set(x, 0, z);
      m.root.rotation.y = heading;
      m.animate(dt, this.curr.speed, this.lastInput.steer, this.curr.slip, 0);
      this.cam.update(dt, x, z, heading, this.curr.speed / CAR.maxSpeed);
      this.scene.followShadow(x, z);
    }

    // other cars: interpolate between buffered snapshots at (now - delay)
    const renderAt = performance.now() - INTERPOLATION_DELAY_MS;
    let a = this.buffer[0];
    let b = this.buffer[0];
    for (let i = 0; i < this.buffer.length; i++) {
      if (this.buffer[i]!.at <= renderAt) a = this.buffer[i];
      else {
        b = this.buffer[i];
        break;
      }
    }
    if (a && b) {
      const span = b.at - a.at;
      const t = span > 0 ? Math.min(1, Math.max(0, (renderAt - a.at) / span)) : 1;
      for (const cb of b.cars) {
        if (cb.id === session.playerId) continue;
        const ca = a.cars.find((c) => c.id === cb.id) ?? cb;
        const m = this.mesh(cb.id);
        m.root.position.set(ca.x + (cb.x - ca.x) * t, 0, ca.z + (cb.z - ca.z) * t);
        m.root.rotation.y = lerpAngle(ca.heading, cb.heading, t);
        m.animate(dt, cb.speed, 0, cb.slip, 0);
      }
    }
    // drop meshes of players that left
    const ids = new Set(s?.cars.map((c) => c.id));
    for (const [id, m] of this.meshes)
      if (s && !ids.has(id)) {
        this.scene.scene.remove(m.root);
        this.meshes.delete(id);
      }

    const room = this.room();
    this.onHud({
      speedKmh: this.curr ? Math.round(Math.abs(this.curr.speed) * 3.6) : 0,
      offTrack: this.curr ? surfaceAt(this.track, queryTrack(this.track, x, z).lateral) !== 'road' : false,
      wrongWay: this.curr ? racing && isWrongWay(this.track, x, z, heading, this.curr.speed) : false,
      lap: Math.min((own?.lap ?? 0) + 1, room?.laps ?? this.track.laps),
      laps: room?.laps ?? this.track.laps,
      place: own?.place ?? 1,
      players: s?.cars.length ?? 1,
      raceTimeMs: s?.raceTimeMs ?? 0,
      finished: own?.finished ?? false,
    });
  }
}
