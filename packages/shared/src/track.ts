// Track format (TrackDef, authored as JSON by Dev B) and track geometry queries.
// See docs/track-format.md.

import {
  DEFAULT_GRASS_WIDTH,
  DEFAULT_LAPS,
  GRID_FIRST_ROW_OFFSET,
  GRID_ROW_SPACING,
  MAX_PLAYERS,
  TRACK_SAMPLES_PER_SEGMENT,
} from './constants';
import { clamp, headingFromDir, mod } from './math';

export interface GridSlot {
  x: number;
  z: number;
  heading: number;
}

/** The JSON track file schema. */
export interface TrackDef {
  id: string;
  name: string;
  /** Road width, m. */
  width: number;
  /** Grass band between road edge and barrier, m. Default DEFAULT_GRASS_WIDTH. */
  grassWidth?: number;
  /** Default DEFAULT_LAPS. */
  laps?: number;
  /** Closed loop of [x, z] points, in driving order. The spline passes through every point. */
  waypoints: [number, number][];
  /**
   * Waypoint indices where checkpoint gates are, strictly increasing.
   * checkpoints[0] is the start/finish line.
   */
  checkpoints: number[];
  /** Optional explicit grid slots (must be just behind the start line). Missing slots are generated. */
  startGrid?: GridSlot[];
}

export interface TrackSample {
  x: number;
  z: number;
  /** Distance along the centre line from sample 0, m. */
  s: number;
  /** Unit direction of the segment from this sample to the next. */
  tx: number;
  tz: number;
  /** Length of the segment to the next sample. */
  len: number;
}

export interface Gate {
  index: number;
  /** Centre of the gate. */
  x: number;
  z: number;
  /** Unit driving direction through the gate. */
  tx: number;
  tz: number;
  /** Distance along the centre line. */
  s: number;
  /** Gate extends this far left and right of the centre line. */
  halfLength: number;
}

export interface Track {
  def: TrackDef;
  id: string;
  name: string;
  width: number;
  halfWidth: number;
  grassWidth: number;
  /** Distance from centre line to the barrier. */
  barrierDist: number;
  laps: number;
  samples: TrackSample[];
  length: number;
  gates: Gate[];
  grid: GridSlot[];
}

export interface TrackQuery {
  /** Distance along the centre line of the nearest point, [0, length). */
  s: number;
  /** Nearest point on the centre line. */
  px: number;
  pz: number;
  /** Unit driving direction there. */
  tx: number;
  tz: number;
  /** Signed distance from the centre line; positive = right of driving direction. */
  lateral: number;
  sampleIndex: number;
}

export class TrackError extends Error {
  constructor(public readonly issues: string[]) {
    super(`Invalid track: ${issues.join('; ')}`);
    this.name = 'TrackError';
  }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Validate unknown JSON as a TrackDef. Throws TrackError listing every problem. */
export function parseTrackDef(json: unknown): TrackDef {
  const issues: string[] = [];
  if (typeof json !== 'object' || json === null) throw new TrackError(['not an object']);
  const o = json as Record<string, unknown>;

  if (typeof o.id !== 'string' || !/^[a-z0-9_-]{1,32}$/.test(o.id)) issues.push('id must match [a-z0-9_-]{1,32}');
  if (typeof o.name !== 'string' || o.name.trim() === '') issues.push('name must be a non-empty string');
  if (!isNum(o.width) || o.width <= 0) issues.push('width must be a positive number');
  if (o.grassWidth !== undefined && (!isNum(o.grassWidth) || o.grassWidth < 0)) issues.push('grassWidth must be >= 0');
  if (o.laps !== undefined && (!Number.isInteger(o.laps) || (o.laps as number) < 1 || (o.laps as number) > 20))
    issues.push('laps must be an integer 1..20');

  const wps = o.waypoints;
  let wpCount = 0;
  if (!Array.isArray(wps) || wps.length < 4) issues.push('waypoints must be an array of at least 4 [x, z] points');
  else {
    wpCount = wps.length;
    wps.forEach((p, i) => {
      if (!Array.isArray(p) || p.length !== 2 || !isNum(p[0]) || !isNum(p[1]))
        issues.push(`waypoints[${i}] must be [x, z]`);
    });
  }

  const cps = o.checkpoints;
  if (!Array.isArray(cps) || cps.length < 2) issues.push('checkpoints must list at least 2 waypoint indices');
  else {
    cps.forEach((c, i) => {
      if (!Number.isInteger(c) || c < 0 || (wpCount > 0 && c >= wpCount))
        issues.push(`checkpoints[${i}] must be a waypoint index`);
      if (i > 0 && !(c > cps[i - 1])) issues.push('checkpoints must be strictly increasing');
    });
  }

  if (o.startGrid !== undefined) {
    if (!Array.isArray(o.startGrid)) issues.push('startGrid must be an array');
    else
      o.startGrid.forEach((g, i) => {
        const s = g as Record<string, unknown>;
        if (typeof g !== 'object' || g === null || !isNum(s.x) || !isNum(s.z) || !isNum(s.heading))
          issues.push(`startGrid[${i}] must be {x, z, heading}`);
      });
  }

  if (issues.length) throw new TrackError([...new Set(issues)]);
  return json as TrackDef;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Build the runtime track (spline samples, gates, grid) from a definition. Pure and deterministic. */
export function buildTrack(def: TrackDef): Track {
  parseTrackDef(def);
  const wps = def.waypoints;
  const n = wps.length;
  const sps = TRACK_SAMPLES_PER_SEGMENT;

  const pts: { x: number; z: number }[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = wps[mod(i - 1, n)]!;
    const p1 = wps[i]!;
    const p2 = wps[(i + 1) % n]!;
    const p3 = wps[(i + 2) % n]!;
    for (let k = 0; k < sps; k++) {
      const t = k / sps;
      pts.push({ x: catmullRom(p0[0], p1[0], p2[0], p3[0], t), z: catmullRom(p0[1], p1[1], p2[1], p3[1], t) });
    }
  }

  const samples: TrackSample[] = [];
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1e-6;
    samples.push({ x: a.x, z: a.z, s, tx: dx / len, tz: dz / len, len });
    s += len;
  }
  const length = s;

  const width = def.width;
  const halfWidth = width / 2;
  const grassWidth = def.grassWidth ?? DEFAULT_GRASS_WIDTH;
  const barrierDist = halfWidth + grassWidth;

  const gates: Gate[] = def.checkpoints.map((wpIndex, index) => {
    const smp = samples[wpIndex * sps]!;
    // Use the averaged tangent of the neighbouring segments for a smoother gate direction.
    const prev = samples[mod(wpIndex * sps - 1, samples.length)]!;
    const tx = smp.tx + prev.tx;
    const tz = smp.tz + prev.tz;
    const tl = Math.hypot(tx, tz) || 1;
    return { index, x: smp.x, z: smp.z, tx: tx / tl, tz: tz / tl, s: smp.s, halfLength: barrierDist + 2 };
  });

  const track: Track = {
    def,
    id: def.id,
    name: def.name,
    width,
    halfWidth,
    grassWidth,
    barrierDist,
    laps: def.laps ?? DEFAULT_LAPS,
    samples,
    length,
    gates,
    grid: [],
  };
  track.grid = buildGrid(track);
  return track;
}

function buildGrid(track: Track): GridSlot[] {
  const explicit = track.def.startGrid ?? [];
  const start = track.gates[0]!;
  const grid: GridSlot[] = [];
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const e = explicit[i];
    if (e) {
      grid.push({ ...e });
      continue;
    }
    const row = Math.floor(i / 2);
    const col = i % 2;
    // Staggered 2-wide grid behind the start line.
    const back = GRID_FIRST_ROW_OFFSET + row * GRID_ROW_SPACING + col * (GRID_ROW_SPACING / 2);
    const p = pointAtDistance(track, start.s - back);
    const side = (col === 0 ? -1 : 1) * Math.min(track.halfWidth * 0.45, 3);
    // right vector = (-tz, tx)
    grid.push({ x: p.x - p.tz * side, z: p.z + p.tx * side, heading: headingFromDir(p.tx, p.tz) });
  }
  return grid;
}

/** Point and direction on the centre line at distance `s` (wraps around). */
export function pointAtDistance(track: Track, s: number): { x: number; z: number; tx: number; tz: number } {
  const ss = mod(s, track.length);
  const smp = track.samples;
  let lo = 0;
  let hi = smp.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (smp[mid]!.s <= ss) lo = mid;
    else hi = mid - 1;
  }
  const a = smp[lo]!;
  const t = clamp((ss - a.s) / a.len, 0, 1);
  return { x: a.x + a.tx * a.len * t, z: a.z + a.tz * a.len * t, tx: a.tx, tz: a.tz };
}

/** Nearest point on the centre line to (x, z). Brute force over all segments: a few hundred, cheap enough. */
export function queryTrack(track: Track, x: number, z: number): TrackQuery {
  const smp = track.samples;
  let best = Infinity;
  let bi = 0;
  let bt = 0;
  for (let i = 0; i < smp.length; i++) {
    const a = smp[i]!;
    const t = clamp((x - a.x) * a.tx + (z - a.z) * a.tz, 0, a.len);
    const px = a.x + a.tx * t;
    const pz = a.z + a.tz * t;
    const d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d2 < best) {
      best = d2;
      bi = i;
      bt = t;
    }
  }
  const a = smp[bi]!;
  const px = a.x + a.tx * bt;
  const pz = a.z + a.tz * bt;
  // right = (-tz, tx)
  const lateral = (x - px) * -a.tz + (z - pz) * a.tx;
  return { s: mod(a.s + bt, track.length), px, pz, tx: a.tx, tz: a.tz, lateral, sampleIndex: bi };
}

export type Surface = 'road' | 'grass' | 'barrier';

export function surfaceAt(track: Track, lateral: number): Surface {
  const d = Math.abs(lateral);
  if (d <= track.halfWidth) return 'road';
  if (d < track.barrierDist) return 'grass';
  return 'barrier';
}

/** True if moving from (ax, az) to (bx, bz) crosses the gate in the driving direction. */
export function crossesGate(gate: Gate, ax: number, az: number, bx: number, bz: number): boolean {
  const alongA = (ax - gate.x) * gate.tx + (az - gate.z) * gate.tz;
  const alongB = (bx - gate.x) * gate.tx + (bz - gate.z) * gate.tz;
  if (!(alongA < 0 && alongB >= 0)) return false;
  const acrossA = (ax - gate.x) * -gate.tz + (az - gate.z) * gate.tx;
  const acrossB = (bx - gate.x) * -gate.tz + (bz - gate.z) * gate.tx;
  const f = -alongA / (alongB - alongA);
  const across = acrossA + f * (acrossB - acrossA);
  return Math.abs(across) <= gate.halfLength;
}

/** Driving the wrong way: facing against the track direction while moving forward. */
export function isWrongWay(track: Track, x: number, z: number, heading: number, speed: number): boolean {
  if (Math.abs(speed) < 2) return false;
  const q = queryTrack(track, x, z);
  const dot = Math.sin(heading) * q.tx + Math.cos(heading) * q.tz;
  return speed > 0 ? dot < -0.3 : dot > 0.3;
}
