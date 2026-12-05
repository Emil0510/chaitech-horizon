// Checkpoints, lap counting (anti-shortcut) and race positions.

import { mod } from './math';
import { crossesGate, queryTrack, type Track } from './track';
import type { RaceProgress } from './types';

export function createProgress(): RaceProgress {
  return {
    lap: 0,
    nextCp: 0,
    started: false,
    gatesPassed: 0,
    finished: false,
    finishTimeMs: null,
    lapTimesMs: [],
    lapStartMs: 0,
  };
}

export type ProgressEvent =
  | { type: 'start' }
  | { type: 'checkpoint'; index: number }
  | { type: 'lap'; lap: number; lapTimeMs: number }
  | { type: 'finish'; totalTimeMs: number };

/**
 * Update progress for a car that moved from (ax, az) to (bx, bz) during this tick.
 * Gates only count in order: crossing gate k while waiting for gate j != k does nothing,
 * so cutting across the infield never completes a lap.
 *
 * Cars start behind the start line: the first crossing of gate 0 only marks `started`.
 * A lap completes when gate 0 is crossed after all other gates.
 */
export function advanceProgress(
  progress: RaceProgress,
  track: Track,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  raceTimeMs: number,
  laps: number = track.laps,
): { progress: RaceProgress; events: ProgressEvent[] } {
  if (progress.finished) return { progress, events: [] };
  const p: RaceProgress = { ...progress, lapTimesMs: [...progress.lapTimesMs] };
  const events: ProgressEvent[] = [];
  const n = track.gates.length;

  // A single tick can move ~2 m at most, but loop in case gates are very close.
  for (let guard = 0; guard < n; guard++) {
    const gate = track.gates[p.nextCp]!;
    if (!crossesGate(gate, ax, az, bx, bz)) break;
    p.gatesPassed++;
    if (p.nextCp === 0) {
      if (!p.started) {
        p.started = true;
        events.push({ type: 'start' });
      } else {
        p.lap++;
        const lapTimeMs = raceTimeMs - p.lapStartMs;
        p.lapTimesMs.push(lapTimeMs);
        p.lapStartMs = raceTimeMs;
        events.push({ type: 'lap', lap: p.lap, lapTimeMs });
        if (p.lap >= laps) {
          p.finished = true;
          p.finishTimeMs = raceTimeMs;
          events.push({ type: 'finish', totalTimeMs: raceTimeMs });
          break;
        }
      }
    } else {
      events.push({ type: 'checkpoint', index: p.nextCp });
    }
    p.nextCp = (p.nextCp + 1) % n;
  }
  return { progress: p, events };
}

/** Distance along the track from (x, z) to the next gate the car must cross. */
export function distanceToNextGate(track: Track, progress: RaceProgress, x: number, z: number): number {
  const gate = track.gates[progress.nextCp]!;
  const q = queryTrack(track, x, z);
  return mod(gate.s - q.s, track.length);
}

export interface RankEntry {
  id: string;
  progress: RaceProgress;
  x: number;
  z: number;
}

/**
 * Race order: finished cars by finish time, then by (gates passed desc, distance to next gate asc).
 * gatesPassed already encodes laps + checkpoint index. Ties broken by id for determinism.
 */
export function rankCars(track: Track, entries: readonly RankEntry[]): string[] {
  const keyed = entries.map((e) => ({
    id: e.id,
    p: e.progress,
    dist: e.progress.finished ? 0 : distanceToNextGate(track, e.progress, e.x, e.z),
  }));
  keyed.sort((a, b) => {
    if (a.p.finished !== b.p.finished) return a.p.finished ? -1 : 1;
    if (a.p.finished && b.p.finished) {
      const d = (a.p.finishTimeMs ?? 0) - (b.p.finishTimeMs ?? 0);
      if (d !== 0) return d;
    } else {
      if (a.p.gatesPassed !== b.p.gatesPassed) return b.p.gatesPassed - a.p.gatesPassed;
      if (a.dist !== b.dist) return a.dist - b.dist;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return keyed.map((k) => k.id);
}
