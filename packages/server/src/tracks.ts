// Track registry: built-in dev tracks + every valid tracks/*.json (Dev B's tracks, B2).

import { BUILTIN_TRACKS, TrackError, buildTrack, parseTrackDef, type Track, type TrackInfo } from '@chaitech/shared';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { log } from './log';

/** Walk up from `start` to the workspace root (package.json with "workspaces"). */
export function findRepoRoot(start = process.cwd()): string | null {
  let dir = resolve(start);
  for (;;) {
    const pkg = join(dir, 'package.json');
    if (existsSync(pkg)) {
      try {
        if (JSON.parse(readFileSync(pkg, 'utf8')).workspaces) return dir;
      } catch {
        /* ignore */
      }
    }
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export class TrackRegistry {
  private tracks = new Map<string, Track>();
  readonly defaultId: string;

  constructor(tracksDir?: string) {
    // JSON tracks first so they become the default once Dev B adds them.
    const dir = tracksDir ?? (findRepoRoot() ? join(findRepoRoot()!, 'tracks') : undefined);
    if (dir && existsSync(dir)) {
      for (const file of readdirSync(dir)
        .filter((f) => f.endsWith('.json'))
        .sort()) {
        const path = join(dir, file);
        try {
          const def = parseTrackDef(JSON.parse(readFileSync(path, 'utf8')));
          if (this.tracks.has(def.id)) throw new Error(`duplicate track id "${def.id}"`);
          this.tracks.set(def.id, buildTrack(def));
          log.info(`track loaded: ${def.id} (${file})`);
        } catch (e) {
          log.warn(`track ${file} skipped:`, e instanceof TrackError ? e.issues.join('; ') : String(e));
        }
      }
    }
    for (const def of BUILTIN_TRACKS) if (!this.tracks.has(def.id)) this.tracks.set(def.id, buildTrack(def));
    this.defaultId = this.tracks.keys().next().value!;
  }

  get(id: string): Track | undefined {
    return this.tracks.get(id);
  }

  list(): TrackInfo[] {
    return [...this.tracks.values()].map((t) => ({ id: t.id, name: t.name }));
  }
}
