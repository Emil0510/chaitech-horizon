import * as THREE from 'three';

// Low-poly placeholder car built from boxes. Faces +z (heading 0).
// Swap the body for the Kenney glTF once the asset pack is added (see README credits).
export const SLOT_COLORS = [0xe0452b, 0x2b7de0, 0xf2c014, 0x2bc46a];

const WHEEL_R = 0.38;

export class CarMesh {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private frontPivots: THREE.Group[] = [];
  private roll = 0;
  private pitch = 0;

  constructor(slot: number) {
    const paint = new THREE.MeshStandardMaterial({
      color: SLOT_COLORS[slot % SLOT_COLORS.length],
      roughness: 0.45,
      metalness: 0.1,
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.6 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x223344, roughness: 0.15, metalness: 0.3 });
    const light = new THREE.MeshStandardMaterial({ color: 0xfff4c8, emissive: 0xfff4c8, emissiveIntensity: 0.6 });
    const tail = new THREE.MeshStandardMaterial({ color: 0xaa1111, emissive: 0x661111 });

    const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      this.body.add(m);
      return m;
    };
    box(1.8, 0.5, 3.9, paint, 0, 0.6, 0); // chassis
    box(1.5, 0.48, 1.9, glass, 0, 1.08, -0.25); // cabin glass
    box(1.52, 0.08, 1.7, paint, 0, 1.36, -0.3); // roof
    box(1.7, 0.12, 0.5, dark, 0, 1.0, -1.85); // spoiler
    box(0.35, 0.14, 0.05, light, -0.6, 0.66, 1.96);
    box(0.35, 0.14, 0.05, light, 0.6, 0.66, 1.96);
    box(0.4, 0.12, 0.05, tail, -0.6, 0.7, -1.96);
    box(0.4, 0.12, 0.05, tail, 0.6, 0.7, -1.96);
    this.root.add(this.body);

    const wheelGeo = new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.32, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [x, z, front] of [
      [-0.92, 1.25, true],
      [0.92, 1.25, true],
      [-0.92, -1.25, false],
      [0.92, -1.25, false],
    ] as const) {
      const w = new THREE.Mesh(wheelGeo, dark);
      w.castShadow = true;
      const pivot = new THREE.Group();
      pivot.position.set(x, WHEEL_R, z);
      pivot.add(w);
      this.root.add(pivot);
      this.wheels.push(w);
      if (front) this.frontPivots.push(pivot);
    }
  }

  /** Visual-only animation: wheel spin, steer angle, body roll/pitch. */
  animate(dt: number, speed: number, steer: number, lateral: number, accel: number) {
    for (const w of this.wheels) w.rotation.x += (speed / WHEEL_R) * dt;
    for (const p of this.frontPivots) p.rotation.y = -steer * 0.45;
    const k = 1 - Math.exp(-dt * 8);
    this.roll += (THREE.MathUtils.clamp(lateral * 0.015, -0.1, 0.1) - this.roll) * k;
    this.pitch += (THREE.MathUtils.clamp(-accel * 0.004, -0.06, 0.06) - this.pitch) * k;
    this.body.rotation.z = this.roll;
    this.body.rotation.x = this.pitch;
  }
}
