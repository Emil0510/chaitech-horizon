// Spline sampling + nearest-point queries for a TrackDef. Pure TS (no Three.js),
// so the render mesh and the (temporary) physics use exactly the same centre line.
// Dev A's A2 owns the authoritative version in shared; swap when it lands.

import type { TrackDef } from '../shared-stub';

export interface TrackSample {
  x: number;
  z: number;
  /** unit tangent (driving direction) */
  tx: number;
  tz: number;
  /** arc length from the start line */
  s: number;
}

export interface Track {
  def: TrackDef;
  samples: TrackSample[];
  length: number;
  halfWidth: number;
  samplesPerSegment: number;
  /** sample index of each checkpoint gate */
  gateSamples: number[];
}

export interface TrackQuery {
  /** nearest point on the centre line */
  x: number;
  z: number;
  tx: number;
  tz: number;
  s: number;
  /** signed sideways offset, + = right of the driving direction */
  offset: number;
  dist: number;
}

const SAMPLES_PER_SEGMENT = 16;

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

export function buildTrack(def: TrackDef): Track {
  const w = def.waypoints;
  const n = w.length;
  const pts: { x: number; z: number }[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = w[(i - 1 + n) % n];
    const p1 = w[i];
    const p2 = w[(i + 1) % n];
    const p3 = w[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j++) {
      const t = j / SAMPLES_PER_SEGMENT;
      pts.push({ x: catmullRom(p0.x, p1.x, p2.x, p3.x, t), z: catmullRom(p0.z, p1.z, p2.z, p3.z, t) });
    }
  }
  const m = pts.length;
  const samples: TrackSample[] = [];
  let s = 0;
  for (let i = 0; i < m; i++) {
    if (i > 0) s += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    const a = pts[(i - 1 + m) % m];
    const b = pts[(i + 1) % m];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    samples.push({ x: pts[i].x, z: pts[i].z, tx: (b.x - a.x) / len, tz: (b.z - a.z) / len, s });
  }
  const last = pts[m - 1];
  const length = s + Math.hypot(pts[0].x - last.x, pts[0].z - last.z);
  return {
    def,
    samples,
    length,
    halfWidth: def.width / 2,
    samplesPerSegment: SAMPLES_PER_SEGMENT,
    gateSamples: def.checkpoints.map((wp) => wp * SAMPLES_PER_SEGMENT),
  };
}

/** Nearest point on the centre line (brute force over segments; ~200 segments, cheap). */
export function queryTrack(track: Track, x: number, z: number): TrackQuery {
  const ss = track.samples;
  const m = ss.length;
  let best = Infinity;
  let bi = 0;
  let bt = 0;
  for (let i = 0; i < m; i++) {
    const a = ss[i];
    const b = ss[(i + 1) % m];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz || 1;
    let t = ((x - a.x) * dx + (z - a.z) * dz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = a.x + dx * t - x;
    const pz = a.z + dz * t - z;
    const d2 = px * px + pz * pz;
    if (d2 < best) {
      best = d2;
      bi = i;
      bt = t;
    }
  }
  const a = ss[bi];
  const b = ss[(bi + 1) % m];
  const qx = a.x + (b.x - a.x) * bt;
  const qz = a.z + (b.z - a.z) * bt;
  const segLen = Math.hypot(b.x - a.x, b.z - a.z);
  const tx = (b.x - a.x) / (segLen || 1);
  const tz = (b.z - a.z) / (segLen || 1);
  const offset = (x - qx) * -tz + (z - qz) * tx;
  return { x: qx, z: qz, tx, tz, s: a.s + segLen * bt, offset, dist: Math.abs(offset) };
}

/** Point + tangent at arc length s (wraps around the loop, negative s allowed). */
export function pointAt(track: Track, s: number) {
  const ss = track.samples;
  const L = track.length;
  s = ((s % L) + L) % L;
  let i = 0;
  while (i < ss.length - 1 && ss[i + 1].s <= s) i++;
  const a = ss[i];
  const b = ss[(i + 1) % ss.length];
  const segLen = (i + 1 < ss.length ? b.s : L) - a.s || 1;
  const t = (s - a.s) / segLen;
  const x = a.x + (b.x - a.x) * t;
  const z = a.z + (b.z - a.z) * t;
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x, z, tx: (b.x - a.x) / len, tz: (b.z - a.z) / len };
}

/** Start position for a grid slot (0..3): two columns, rows behind the start line. */
export function gridSlot(track: Track, slot: number) {
  const g = track.def.grid;
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -1 : 1; // slot 0 on the left (pole)
  const p = pointAt(track, -(g.firstRowOffset + row * g.rowSpacing));
  // right vector = (-tz, tx)
  return {
    x: p.x - p.tz * g.columnOffset * side,
    z: p.z + p.tx * g.columnOffset * side,
    heading: Math.atan2(p.tx, p.tz),
  };
}
