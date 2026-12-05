import * as THREE from 'three';
import { loadModel, paintedColormap } from './assets';
import { carModel, type CarModel } from './carModels';

// Player car: a Kenney car-kit model (CC0, see carModels.ts), repainted per slot. Faces +z.
// A box car shows until the model has loaded (or if loading fails).
export const SLOT_COLORS = [0xe0452b, 0x2b7de0, 0xf2c014, 0x2bc46a];

export class CarMesh {
  readonly root = new THREE.Group();
  private body: THREE.Object3D;
  private wheels: THREE.Object3D[] = [];
  private frontWheels: THREE.Object3D[] = [];
  private wheelRadius = 0.38;
  private spin = 0;
  private roll = 0;
  private pitch = 0;

  constructor(slot: number, carId?: string) {
    const color = SLOT_COLORS[slot % SLOT_COLORS.length]!;
    const def = carModel(carId);
    this.body = placeholderBody(color);
    this.root.add(this.body);
    loadModel(def.file)
      .then((gltf) => this.useModel(gltf.scene, color, def))
      .catch((err) => console.warn('[car] model failed, keeping placeholder', err));
  }

  private async useModel(source: THREE.Object3D, color: number, def: CarModel) {
    const model = source.clone(true);
    model.scale.setScalar(def.scale);
    let map: THREE.Texture | null = null;
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        map ??= (m.material as THREE.MeshStandardMaterial).map;
      }
    });
    if (map) {
      const painted = await paintedColormap(map, color, def.paintCell);
      model.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = (m.material as THREE.MeshStandardMaterial).clone();
        mat.map = painted;
        m.material = mat;
      });
    }
    const body = model.getObjectByName('body');
    const wheels = ['wheel-front-left', 'wheel-front-right', 'wheel-back-left', 'wheel-back-right']
      .map((n) => model.getObjectByName(n))
      .filter((w): w is THREE.Object3D => !!w);
    if (!body || wheels.length !== 4) {
      console.warn('[car] unexpected model layout, keeping placeholder');
      return;
    }
    for (const w of wheels) w.rotation.order = 'YXZ'; // steer (y) then spin (x)
    // loose body parts (e.g. the Muscle GT spoiler) should roll/pitch with the body
    const spoiler = model.getObjectByName('spoiler');
    if (spoiler) body.attach(spoiler);
    this.root.remove(this.body);
    this.root.add(model);
    this.body = body;
    this.wheels = wheels;
    this.frontWheels = wheels.slice(0, 2);
    this.wheelRadius = 0.3 * def.scale;
  }

  /** Visual-only animation: wheel spin, steer angle, body roll/pitch. */
  animate(dt: number, speed: number, steer: number, lateral: number, accel: number) {
    this.spin += (speed / this.wheelRadius) * dt;
    for (const w of this.wheels) w.rotation.x = this.spin;
    for (const w of this.frontWheels) w.rotation.y = -steer * 0.45;
    const k = 1 - Math.exp(-dt * 8);
    this.roll += (THREE.MathUtils.clamp(lateral * 0.015, -0.1, 0.1) - this.roll) * k;
    this.pitch += (THREE.MathUtils.clamp(-accel * 0.004, -0.06, 0.06) - this.pitch) * k;
    this.body.rotation.z = this.roll;
    this.body.rotation.x = this.pitch;
  }
}

function placeholderBody(color: number) {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.45 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x223344, roughness: 0.15 });
  const add = (w: number, h: number, d: number, mat: THREE.Material, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(0, y, z);
    m.castShadow = true;
    g.add(m);
  };
  add(1.8, 0.5, 3.9, paint, 0.6, 0);
  add(1.5, 0.48, 1.9, glass, 1.08, -0.25);
  return g;
}
