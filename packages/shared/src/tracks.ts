// Built-in development tracks so server + tests work before Dev B's tracks/track01.json exists (B2).
// Real tracks live in the repo's top-level `tracks/*.json` and are loaded by the server.

import type { TrackDef } from './track';

export const TEST_OVAL: TrackDef = {
  id: 'test-oval',
  name: 'Test Oval',
  width: 14,
  waypoints: [
    [0, -50],
    [50, -50],
    [85, -35],
    [95, 0],
    [85, 35],
    [50, 50],
    [0, 50],
    [-50, 50],
    [-85, 35],
    [-95, 0],
    [-85, -35],
    [-50, -50],
  ],
  checkpoints: [0, 3, 6, 9],
};

export const TEST_KIDNEY: TrackDef = {
  id: 'test-kidney',
  name: 'Test Kidney',
  width: 13,
  grassWidth: 7,
  waypoints: [
    [0, -60],
    [60, -60],
    [100, -30],
    [100, 20],
    [70, 50],
    [30, 30],
    [0, 10],
    [-30, 30],
    [-70, 50],
    [-100, 20],
    [-100, -30],
    [-60, -60],
  ],
  checkpoints: [0, 3, 6, 9],
};

export const BUILTIN_TRACKS: readonly TrackDef[] = [TEST_OVAL, TEST_KIDNEY];
