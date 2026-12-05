import type { TrackDef } from '../shared-stub';
import track01 from '../../../../tracks/track01.json';
import { buildTrack } from './geometry';

// Track registry. JSON lives in /tracks so the server and tests can load the same files.
export const TRACK_DEFS: Record<string, TrackDef> = {
  [track01.id]: track01 as TrackDef,
};

export const DEFAULT_TRACK = buildTrack(TRACK_DEFS.track01);
