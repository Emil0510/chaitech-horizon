import * as THREE from 'three';
import { pointAt, queryTrack, type Track } from '../track/geometry';
import { CAR } from '../sim/tempPhysics';

// Builds the visible track from the same samples the physics uses:
// road ribbon, red/white kerbs, low barrier walls, start/finish line, low-poly trees.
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

function trees(track: Track, count: number) {
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 1.6, 6);
  const leafGeo = new THREE.ConeGeometry(1.6, 3.6, 7);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x6b4a2b }), count);
  const leaves = new THREE.InstancedMesh(
    leafGeo,
    new THREE.MeshStandardMaterial({ color: 0x2f7a3a, flatShading: true }),
    count,
  );
  trunks.castShadow = leaves.castShadow = true;
  const rand = rng(1234);
  const keepOut = track.halfWidth + CAR.barrierMargin + 4;
  const m = new THREE.Matrix4();
  let placed = 0;
  for (let tries = 0; placed < count && tries < count * 20; tries++) {
    const x = (rand() - 0.5) * 320;
    const z = (rand() - 0.5) * 260;
    if (queryTrack(track, x, z).dist < keepOut) continue;
    const s = 0.7 + rand() * 0.8;
    m.compose(
      new THREE.Vector3(x, 0.8 * s, z),
      new THREE.Quaternion(),
      new THREE.Vector3(s, s, s),
    );
    trunks.setMatrixAt(placed, m);
    m.compose(
      new THREE.Vector3(x, (1.6 + 1.8) * s, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI),
      new THREE.Vector3(s, s, s),
    );
    leaves.setMatrixAt(placed, m);
    placed++;
  }
  trunks.count = leaves.count = placed;
  const g = new THREE.Group();
  g.add(trunks, leaves);
  return g;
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
  g.add(trees(track, 140));
  return g;
}
