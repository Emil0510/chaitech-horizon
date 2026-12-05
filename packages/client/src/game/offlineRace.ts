import type { CarState, InputFrame } from '../shared-stub';
import type { GameScene } from '../render/scene';
import { CarMesh } from '../render/car';
import { ChaseCamera } from '../render/chaseCamera';
import { KeyboardInput } from '../input/keyboard';
import { gridSlot, queryTrack, type Track } from '../track/geometry';
import { CAR, stepCar } from '../sim/tempPhysics';

// B1: offline driving. Fixed 60 Hz simulation (same rate as the server will run),
// rendering interpolates between the last two sim states.
const DT = 1 / 60;

export interface OfflineHud {
  speedKmh: number;
  offTrack: boolean;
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
  private lastInput: InputFrame = { seq: 0, throttle: 0, steer: 0, brake: 0 };
  private acc = 0;

  constructor(
    private scene: GameScene,
    private track: Track,
    private onHud: (h: OfflineHud) => void,
    carId?: string,
    slot = 0,
  ) {
    this.car = new CarMesh(slot, carId);
    this.cam = new ChaseCamera(scene.camera);
    const g = gridSlot(track, slot);
    this.curr = { id: 'local', x: g.x, z: g.z, heading: g.heading, speed: 0, lateral: 0, lap: 0, cp: 1 };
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
    while (this.acc >= DT) {
      this.prev = this.curr;
      this.lastInput = this.input.sample(DT);
      this.curr = stepCar(this.curr, this.lastInput, DT, this.track);
      this.acc -= DT;
    }
    const t = this.acc / DT;
    const x = this.prev.x + (this.curr.x - this.prev.x) * t;
    const z = this.prev.z + (this.curr.z - this.prev.z) * t;
    const heading = lerpAngle(this.prev.heading, this.curr.heading, t);

    this.car.root.position.set(x, 0, z);
    this.car.root.rotation.y = heading;
    this.car.animate(dt, this.curr.speed, this.lastInput.steer, this.curr.lateral, (this.curr.speed - this.prev.speed) / DT);
    this.cam.update(dt, x, z, heading, this.curr.speed / CAR.maxSpeed);
    this.scene.followShadow(x, z);

    this.onHud({
      speedKmh: Math.round(Math.abs(this.curr.speed) * 3.6),
      offTrack: queryTrack(this.track, x, z).dist > this.track.halfWidth,
    });
  }
}
