import {
  CAR,
  TICK_DT,
  advanceProgress,
  createCar,
  createProgress,
  isWrongWay,
  queryTrack,
  stepCar,
  surfaceAt,
  type CarState,
  type InputFrame,
  type RaceProgress,
  type Track,
} from '@chaitech/shared';
import type { GameScene } from '../render/scene';
import { CarMesh } from '../render/car';
import { ChaseCamera } from '../render/chaseCamera';
import { KeyboardInput } from '../input/keyboard';

// B1: offline driving with the shared physics. Fixed 60 Hz simulation (same rate and code
// as the server), rendering interpolates between the last two sim states.

export interface OfflineHud {
  speedKmh: number;
  offTrack: boolean;
  wrongWay: boolean;
  /** 1-based lap being driven (capped at the lap count) */
  lap: number;
  laps: number;
}

function lerpAngle(a: number, b: number, t: number) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}

export class OfflineRace {
  private input = new KeyboardInput();
  private car: CarMesh;
  private cam: ChaseCamera;
  private prev: CarState;
  private curr: CarState;
  private progress: RaceProgress = createProgress();
  private lastInput: InputFrame = { seq: 0, throttle: 0, steer: 0, brake: 0 };
  private acc = 0;
  private timeMs = 0;

  constructor(
    private scene: GameScene,
    private track: Track,
    private onHud: (h: OfflineHud) => void,
    carId?: string,
    slot = 0,
  ) {
    this.car = new CarMesh(slot, carId);
    this.cam = new ChaseCamera(scene.camera);
    const g = track.grid[slot] ?? track.grid[0]!;
    this.curr = createCar(g.x, g.z, g.heading);
    this.prev = this.curr;
  }

  start() {
    this.scene.scene.add(this.car.root);
    this.input.attach();
    this.cam.reset();
    this.scene.onFrame = (dt) => this.frame(dt);
  }

  stop() {
    this.scene.onFrame = undefined;
    this.input.detach();
    this.scene.scene.remove(this.car.root);
  }

  private frame(dt: number) {
    this.acc = Math.min(this.acc + dt, 0.25);
    while (this.acc >= TICK_DT) {
      this.prev = this.curr;
      this.lastInput = this.input.sample(TICK_DT);
      this.curr = stepCar(this.curr, this.lastInput, TICK_DT, this.track);
      this.timeMs += TICK_DT * 1000;
      this.progress = advanceProgress(
        this.progress,
        this.track,
        this.prev.x,
        this.prev.z,
        this.curr.x,
        this.curr.z,
        this.timeMs,
      ).progress;
      this.acc -= TICK_DT;
    }
    const t = this.acc / TICK_DT;
    const x = this.prev.x + (this.curr.x - this.prev.x) * t;
    const z = this.prev.z + (this.curr.z - this.prev.z) * t;
    const heading = lerpAngle(this.prev.heading, this.curr.heading, t);

    this.car.root.position.set(x, 0, z);
    this.car.root.rotation.y = heading;
    this.car.animate(
      dt,
      this.curr.speed,
      this.lastInput.steer,
      this.curr.slip,
      (this.curr.speed - this.prev.speed) / TICK_DT,
    );
    this.cam.update(dt, x, z, heading, this.curr.speed / CAR.maxSpeed);
    this.scene.followShadow(x, z);

    const laps = this.track.laps;
    this.onHud({
      speedKmh: Math.round(Math.abs(this.curr.speed) * 3.6),
      offTrack: surfaceAt(this.track, queryTrack(this.track, x, z).lateral) !== 'road',
      wrongWay: isWrongWay(this.track, x, z, heading, this.curr.speed),
      lap: Math.min(this.progress.lap + 1, laps),
      laps,
    });
  }
}
