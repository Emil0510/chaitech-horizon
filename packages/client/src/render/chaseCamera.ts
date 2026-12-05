import * as THREE from 'three';

// Smoothed chase camera with speed-based FOV.
const DIST = 7.5;
const HEIGHT = 3.2;
const LOOK_AHEAD = 3;
const BASE_FOV = 62;
const FOV_BOOST = 18;

export class ChaseCamera {
  private pos = new THREE.Vector3();
  private look = new THREE.Vector3();
  private initialised = false;

  constructor(private camera: THREE.PerspectiveCamera) {}

  update(dt: number, x: number, z: number, heading: number, speedRatio: number) {
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const wantPos = new THREE.Vector3(x - fx * DIST, HEIGHT, z - fz * DIST);
    const wantLook = new THREE.Vector3(x + fx * LOOK_AHEAD, 1, z + fz * LOOK_AHEAD);
    if (!this.initialised) {
      this.pos.copy(wantPos);
      this.look.copy(wantLook);
      this.initialised = true;
    }
    this.pos.lerp(wantPos, 1 - Math.exp(-dt * 6));
    this.look.lerp(wantLook, 1 - Math.exp(-dt * 12));
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    const fov = BASE_FOV + FOV_BOOST * Math.min(1, Math.abs(speedRatio));
    this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt * 4));
    this.camera.updateProjectionMatrix();
  }

  reset() {
    this.initialised = false;
  }
}
