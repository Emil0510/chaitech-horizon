import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Kenney CC0 models (public/models, see README credits). Loaded once and cached.
const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF>>();

export function loadModel(path: string): Promise<GLTF> {
  let p = cache.get(path);
  if (!p) {
    p = loader.loadAsync(`${import.meta.env.BASE_URL}models/${path}`);
    cache.set(path, p);
  }
  return p;
}

// ---- Car paint ----
// Kenney car-kit models share one palette texture. Each model's paint lives in one
// 32x128 px block (column `cell`, rows 128-255) of the 512x512 colormap; we recolour just
// that block per player colour, keeping each texel's brightness relative to the block's
// middle so the gradient shading survives.
function luma(r: number, g: number, b: number) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const paintCache = new Map<string, Promise<THREE.Texture>>();

export function paintedColormap(
  source: THREE.Texture,
  color: number,
  cell: number,
): Promise<THREE.Texture> {
  const key = `${cell}:${color}`;
  let p = paintCache.get(key);
  if (!p) {
    p = Promise.resolve().then(() => {
      const img = source.image as HTMLImageElement | ImageBitmap;
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      const unit = img.width / 16; // 32 px on the 512 px map
      const x = cell * unit;
      const y = img.height / 4;
      const w = unit;
      const h = img.height / 4;
      const data = ctx.getImageData(x, y, w, h);
      const d = data.data;
      const mid = ((h / 2) * w + w / 2) * 4;
      const refLuma = luma(d[mid], d[mid + 1], d[mid + 2]) || 1;
      const c = new THREE.Color(color);
      const tr = c.r * 255;
      const tg = c.g * 255;
      const tb = c.b * 255;
      for (let i = 0; i < d.length; i += 4) {
        const k = luma(d[i], d[i + 1], d[i + 2]) / refLuma;
        d[i] = Math.min(255, tr * k);
        d[i + 1] = Math.min(255, tg * k);
        d[i + 2] = Math.min(255, tb * k);
      }
      ctx.putImageData(data, x, y);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = source.colorSpace;
      tex.flipY = source.flipY;
      tex.magFilter = source.magFilter;
      tex.minFilter = source.minFilter;
      return tex;
    });
    paintCache.set(key, p);
  }
  return p;
}

// ---- Instanced scenery ----
export interface Placement {
  x: number;
  z: number;
  scale: number;
  rotY: number;
}

/** One InstancedMesh per mesh in the model, so a whole forest is a handful of draw calls. */
export async function instanceModel(path: string, placements: Placement[]): Promise<THREE.Group> {
  const gltf = await loadModel(path);
  const group = new THREE.Group();
  if (!placements.length) return group;
  gltf.scene.updateMatrixWorld(true);
  const inst = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    // nature-kit exports metallicFactor 1, which renders near-black without an env map
    const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
      const c = m.clone() as THREE.MeshStandardMaterial;
      if ('metalness' in c) c.metalness = 0;
      return c;
    });
    const im = new THREE.InstancedMesh(
      mesh.geometry,
      Array.isArray(mesh.material) ? mats : mats[0],
      placements.length,
    );
    im.castShadow = true;
    im.receiveShadow = true;
    placements.forEach((p, i) => {
      q.setFromAxisAngle(up, p.rotY);
      inst.compose(new THREE.Vector3(p.x, 0, p.z), q, new THREE.Vector3(p.scale, p.scale, p.scale));
      im.setMatrixAt(i, inst.clone().multiply(mesh.matrixWorld));
    });
    im.computeBoundingSphere();
    group.add(im);
  });
  return group;
}
