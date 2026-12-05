import * as THREE from 'three';

// Base Three.js scene: renderer, ground, lights, fog, resize. B1 adds the car + chase camera.
export class GameScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(65, 1, 0.1, 500);
  private placeholder: THREE.Mesh;
  private running = false;
  private clock = new THREE.Clock();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;

    const sky = new THREE.Color(0x9fd3ff);
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(sky, 60, 220);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x557744, 1.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(30, 50, 20);
    sun.castShadow = true;
    this.scene.add(sun);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(500, 500),
      new THREE.MeshStandardMaterial({ color: 0x5c9e4a }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Placeholder car until the Kenney glTF is wired up in B1.
    this.placeholder = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.8, 3.6),
      new THREE.MeshStandardMaterial({ color: 0xe0452b }),
    );
    this.placeholder.position.y = 0.4;
    this.placeholder.castShadow = true;
    this.scene.add(this.placeholder);

    this.camera.position.set(0, 4, 9);
    this.camera.lookAt(0, 0.5, 0);

    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  private resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.clock.start();
    this.renderer.setAnimationLoop(() => {
      this.placeholder.rotation.y += this.clock.getDelta() * 0.6;
      this.renderer.render(this.scene, this.camera);
    });
  }

  stop() {
    this.running = false;
    this.renderer.setAnimationLoop(null);
  }
}
