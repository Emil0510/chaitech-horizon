import { BUILTIN_TRACKS, TrackError, buildTrack, parseTrackDef, type Track } from '@chaitech/shared';

// Same registry rules as the server (packages/server/src/tracks.ts): every valid
// tracks/*.json first (sorted by file name), then the built-in dev tracks.
const files = import.meta.glob('../../../../tracks/*.json', { eager: true, import: 'default' });

function load(): Track[] {
  const tracks = new Map<string, Track>();
  for (const path of Object.keys(files).sort()) {
    try {
      const def = parseTrackDef(files[path]);
      if (!tracks.has(def.id)) tracks.set(def.id, buildTrack(def));
    } catch (e) {
      console.warn(`[tracks] ${path} skipped:`, e instanceof TrackError ? e.issues.join('; ') : e);
    }
  }
  for (const def of BUILTIN_TRACKS) if (!tracks.has(def.id)) tracks.set(def.id, buildTrack(def));
  return [...tracks.values()];
}

export const TRACKS: readonly Track[] = load();
export const DEFAULT_TRACK: Track = TRACKS[0]!;

export function getTrack(id: string | undefined): Track {
  return TRACKS.find((t) => t.id === id) ?? DEFAULT_TRACK;
}
