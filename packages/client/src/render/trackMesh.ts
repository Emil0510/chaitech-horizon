import * as THREE from 'three';
import { pointAt, queryTrack, type Track } from '../track/geometry';
import { CAR } from '../sim/tempPhysics';
import { instanceModel, type Placement } from './assets';

// Builds the visible track from the same samples the physics uses:
// road ribbon, red/white kerbs, low barrier walls, start/finish line, Kenney scenery.
const KERB_WIDTH = 1.2;
const WALL_HEIGHT = 0.9;

/** One strip between two sideways offsets (+ = right), optionally raised as a wall. */
function strip(
  track: Track,
  inner: number,
  outer: number,
  y: number,
  colorAt: (i: number) => THREE.Color,
  wall = false,
) {
  const ss = track.samples;
  const pos: number[] = [];
  const col: number[] = [];
  for (let i = 0; i < ss.length; i++) {
    const a = ss[i];
    const b = ss[(i + 1) % ss.length];
    const c = colorAt(i);
    const pa = (o: number, h: number) => [a.x - a.tz * o, h, a.z + a.tx * o];
    const pb = (o: number, h: number) => [b.x - b.tz * o, h, b.z + b.tx * o];
    // two triangles per quad; non-shared vertices so stripes get hard colour edges
    const [a0, a1, b0, b1] = wall
      ? [pa(inner, y), pa(inner, y + WALL_HEIGHT), pb(inner, y), pb(inner, y + WALL_HEIGHT)]
      : [pa(inner, y), pa(outer, y), pb(inner, y), pb(outer, y)];
    pos.push(...a0, ...b0, ...a1, ...a1, ...b0, ...b1);
    for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
  );
  m.receiveShadow = true;
  if (wall) m.castShadow = true;
  return m;
}

function startLine(track: Track) {
  const size = 1;
  const cols = Math.round(track.def.width / size);
  const canvas = document.createElement('canvas');
  canvas.width = cols * 8;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  for (let x = 0; x < cols; x++)
    for (let y = 0; y < 2; y++) {
      ctx.fillStyle = (x + y) % 2 ? '#111' : '#fff';
      ctx.fillRect(x * 8, y * 8, 8, 8);
    }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(track.def.width, 2 * size),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }),
  );
  const p = pointAt(track, 0);
  // yaw to the driving direction first, then lay flat: local x (width) spans the road
  m.rotation.order = 'YXZ';
  m.rotation.y = Math.atan2(p.tx, p.tz);
  m.rotation.x = -Math.PI / 2;
  m.position.set(p.x, 0.03, p.z);
  m.receiveShadow = true;
  return m;
}

/** Deterministic pseudo-random so every client sees the same trees. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Kenney nature-kit (CC0) models scattered outside the barrier. [path, base scale, share]
const SCENERY: [string, number, number][] = [
  ['nature/tree_pineDefaultA.glb', 5, 0.24],
  ['nature/tree_pineRoundA.glb', 5, 0.16],
  ['nature/tree_default.glb', 5.5, 0.14],
  ['nature/tree_oak.glb', 5.5, 0.12],
  ['nature/tree_detailed.glb', 5, 0.1],
  ['nature/plant_bushLarge.glb', 6, 0.1],
  ['nature/plant_bushDetailed.glb', 6, 0.06],
  ['nature/rock_largeA.glb', 4, 0.04],
  ['nature/rock_largeC.glb', 4, 0.04],
];

/** Group fills in once the models load; placement is deterministic so all clients match. */
function scenery(track: Track, count: number) {
  const group = new THREE.Group();
  group.name = 'scenery';
  const rand = rng(1234);
  const keepOut = track.halfWidth + CAR.barrierMargin + 4;
  const buckets: Placement[][] = SCENERY.map(() => []);
  let placed = 0;
  for (let tries = 0; placed < count && tries < count * 20; tries++) {
    const x = (rand() - 0.5) * 340;
    const z = (rand() - 0.5) * 280;
    const pick = rand();
    const rotY = rand() * Math.PI * 2;
    const jitter = 0.75 + rand() * 0.5;
    if (queryTrack(track, x, z).dist < keepOut) continue;
    let acc = 0;
    let k = 0;
    for (; k < SCENERY.length - 1; k++) {
      acc += SCENERY[k][2];
      if (pick < acc) break;
    }
    buckets[k].push({ x, z, rotY, scale: SCENERY[k][1] * jitter });
    placed++;
  }
  SCENERY.forEach(([path], k) => {
    instanceModel(path, buckets[k])
      .then((g) => group.add(g))
      .catch((err) => console.warn('[scenery] failed to load', path, err));
  });
  return group;
}

export function buildTrackMesh(track: Track): THREE.Group {
  const hw = track.halfWidth;
  const wallAt = hw + CAR.barrierMargin;
  const asphalt = new THREE.Color(0x3a3d44);
  const red = new THREE.Color(0xd63a2f);
  const white = new THREE.Color(0xf2f2f2);
  const blue = new THREE.Color(0x3f6fd8);
  const kerb = (i: number) => (Math.floor(i / 2) % 2 ? red : white);
  const wall = (i: number) => (Math.floor(i / 4) % 2 ? blue : white);

  const g = new THREE.Group();
  g.name = 'track';
  g.add(strip(track, -hw, hw, 0.02, () => asphalt));
  g.add(strip(track, hw, hw + KERB_WIDTH, 0.025, kerb));
  g.add(strip(track, -hw - KERB_WIDTH, -hw, 0.025, kerb));
  g.add(strip(track, wallAt, wallAt, 0, wall, true));
  g.add(strip(track, -wallAt, -wallAt, 0, wall, true));
  g.add(startLine(track));
  g.add(scenery(track, 220));
  return g;
}
