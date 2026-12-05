import * as THREE from 'three';
import type { Track } from '../track/geometry';
import { buildTrackMesh } from './trackMesh';
import { buildDebugOverlay } from './debugOverlay';

// Base Three.js scene: renderer, sky/fog, lights, ground, track, resize.
// Game code hooks in via onFrame; the menu shows a slow orbit over the track.
export class GameScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 600);
  onFrame?: (dt: number) => void;
  private clock = new THREE.Clock();
  private sun: THREE.DirectionalLight;
  private trackGroup?: THREE.Group;
  private debug?: THREE.Group;
  private orbit = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const sky = new THREE.Color(0x9fd3ff);
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(sky, 90, 320);

    this.scene.add(new THREE.HemisphereLight(0xdff1ff, 0x4d6b3a, 1.3));
    this.sun = new THREE.DirectionalLight(0xffffff, 1.8);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -40;
    sc.right = sc.top = 40;
    sc.near = 1;
    sc.far = 150;
    this.scene.add(this.sun, this.sun.target);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(800, 800),
      new THREE.MeshStandardMaterial({ color: 0x5c9e4a, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Backquote' && this.debug) this.debug.visible = !this.debug.visible;
    });
    this.resize();

    this.clock.start();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  setTrack(track: Track) {
    if (this.trackGroup) this.scene.remove(this.trackGroup);
    if (this.debug) this.scene.remove(this.debug);
    this.trackGroup = buildTrackMesh(track);
    this.debug = buildDebugOverlay(track);
    this.scene.add(this.trackGroup, this.debug);
  }

  /** Keep the shadow camera centred on what we're looking at. */
  followShadow(x: number, z: number) {
    this.sun.position.set(x + 30, 60, z + 20);
    this.sun.target.position.set(x, 0, z);
  }

  private frame() {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    if (this.onFrame) {
      this.onFrame(dt);
    } else {
      // menu backdrop: slow orbit over the track
      this.orbit += dt * 0.05;
      this.camera.position.set(Math.sin(this.orbit) * 150, 70, Math.cos(this.orbit) * 150);
      this.camera.lookAt(0, 0, 0);
      if (this.camera.fov !== 55) {
        this.camera.fov = 55;
        this.camera.updateProjectionMatrix();
      }
      this.followShadow(0, 0);
    }
    this.renderer.render(this.scene, this.camera);
  }

  private resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
