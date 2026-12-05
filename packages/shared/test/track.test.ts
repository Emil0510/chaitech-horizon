import { describe, expect, it } from 'vitest';
import {
  BUILTIN_TRACKS,
  MAX_PLAYERS,
  TEST_OVAL,
  TrackError,
  buildTrack,
  crossesGate,
  isWrongWay,
  mod,
  normalizeRoomCode,
  parseTrackDef,
  pointAtDistance,
  queryTrack,
  sanitizeName,
  surfaceAt,
} from '../src';

describe('buildTrack', () => {
  for (const def of BUILTIN_TRACKS) {
    it(`${def.id}: builds samples, gates and a grid on the road behind the start line`, () => {
      const t = buildTrack(def);
      expect(t.length).toBeGreaterThan(200);
      expect(t.gates).toHaveLength(def.checkpoints.length);
      expect(t.grid).toHaveLength(MAX_PLAYERS);
      const start = t.gates[0]!;
      for (const slot of t.grid) {
        const q = queryTrack(t, slot.x, slot.z);
        expect(Math.abs(q.lateral)).toBeLessThan(t.halfWidth);
        // behind the start line: just before gate 0 along the track
        const behind = mod(start.s - q.s, t.length);
        expect(behind).toBeGreaterThan(2);
        expect(behind).toBeLessThan(40);
        // facing the driving direction
        const dot = Math.sin(slot.heading) * q.tx + Math.cos(slot.heading) * q.tz;
        expect(dot).toBeGreaterThan(0.9);
      }
      // grid slots don't overlap
      for (let i = 0; i < t.grid.length; i++)
        for (let j = i + 1; j < t.grid.length; j++)
          expect(Math.hypot(t.grid[i]!.x - t.grid[j]!.x, t.grid[i]!.z - t.grid[j]!.z)).toBeGreaterThan(3);
    });
  }

  it('spline passes through the waypoints', () => {
    const t = buildTrack(TEST_OVAL);
    for (const [x, z] of TEST_OVAL.waypoints) expect(Math.abs(queryTrack(t, x, z).lateral)).toBeLessThan(1e-6);
  });

  it('uses explicit start grid slots when given', () => {
    const t = buildTrack({ ...TEST_OVAL, startGrid: [{ x: -10, z: -50, heading: Math.PI / 2 }] });
    expect(t.grid[0]).toEqual({ x: -10, z: -50, heading: Math.PI / 2 });
    expect(t.grid).toHaveLength(MAX_PLAYERS);
  });
});

describe('queryTrack / surfaces', () => {
  const t = buildTrack(TEST_OVAL);
  it('lateral is positive on the right of the driving direction', () => {
    // bottom straight runs +x at z=-50; heading PI/2, right = (-cos h, sin h) = (0, 1) => +z
    expect(queryTrack(t, 0, -47).lateral).toBeCloseTo(3, 1);
    expect(queryTrack(t, 0, -53).lateral).toBeCloseTo(-3, 1);
    expect(surfaceAt(t, 3)).toBe('road');
    expect(surfaceAt(t, 10)).toBe('grass');
    expect(surfaceAt(t, -20)).toBe('barrier');
  });

  it('pointAtDistance wraps and matches queryTrack', () => {
    const p = pointAtDistance(t, t.length * 2.25);
    expect(queryTrack(t, p.x, p.z).s).toBeCloseTo(t.length * 0.25, 3);
  });

  it('isWrongWay detects driving against the track', () => {
    expect(isWrongWay(t, 0, -50, Math.PI / 2, 20)).toBe(false);
    expect(isWrongWay(t, 0, -50, -Math.PI / 2, 20)).toBe(true);
    expect(isWrongWay(t, 0, -50, -Math.PI / 2, 0.5)).toBe(false);
  });
});

describe('crossesGate', () => {
  const t = buildTrack(TEST_OVAL);
  const g = t.gates[0]!; // at (0, -50), direction +x
  it('counts forward crossings only, within the gate width', () => {
    expect(crossesGate(g, -1, -50, 1, -50)).toBe(true);
    expect(crossesGate(g, 1, -50, -1, -50)).toBe(false); // backwards
    expect(crossesGate(g, -1, -50, -0.5, -50)).toBe(false); // not reached
    expect(crossesGate(g, -1, -90, 1, -90)).toBe(false); // outside the gate
  });
});

describe('parseTrackDef', () => {
  it('accepts the built-in tracks (and JSON round trip)', () => {
    for (const d of BUILTIN_TRACKS) expect(parseTrackDef(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });
  it('lists every problem', () => {
    try {
      parseTrackDef({ id: 'Bad Id', width: -1, waypoints: [[0, 0]], checkpoints: [2, 1] });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(TrackError);
      const issues = (e as TrackError).issues.join('\n');
      expect(issues).toMatch(/id/);
      expect(issues).toMatch(/name/);
      expect(issues).toMatch(/width/);
      expect(issues).toMatch(/waypoints/);
      expect(issues).toMatch(/increasing/);
    }
  });
});

describe('validation', () => {
  it('sanitizeName trims, strips control chars and limits length', () => {
    expect(sanitizeName('  Ali   Veli ')).toBe('Ali Veli');
    expect(sanitizeName('a\u0000b‮c')).toBe('abc');
    expect(sanitizeName('x'.repeat(40))).toHaveLength(16);
    expect(sanitizeName('   ')).toBeNull();
    expect(sanitizeName(42)).toBeNull();
    expect(sanitizeName('Müşfiq Ağa')).toBe('Müşfiq Ağa');
  });
  it('normalizeRoomCode', () => {
    expect(normalizeRoomCode(' abcd ')).toBe('ABCD');
    expect(normalizeRoomCode('AB1D')).toBeNull();
    expect(normalizeRoomCode('ABCDE')).toBeNull();
    expect(normalizeRoomCode('ABOI')).toBeNull();
  });
});
