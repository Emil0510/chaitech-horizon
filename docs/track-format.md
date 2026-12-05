# Track format (`tracks/*.json`)

Schema: `TrackDef` in `packages/shared/src/track.ts`. Validated by `parseTrackDef` (the server logs every problem and skips the file).

```json
{
  "id": "track01",
  "name": "Harbour Loop",
  "width": 14,
  "grassWidth": 8,
  "laps": 3,
  "waypoints": [[0, -50], [50, -50], [85, -35], [95, 0], [85, 35], [50, 50], [0, 50], [-50, 50], [-85, 35], [-95, 0], [-85, -35], [-50, -50]],
  "checkpoints": [0, 3, 6, 9]
}
```

| Field | Meaning |
|---|---|
| `id` | `[a-z0-9_-]`, unique. Used in `room:setTrack`. |
| `width` | Road width in metres. |
| `grassWidth` | Optional (default 8). Grass between road edge and barrier: slow (heavy drag). The barrier is a hard edge. |
| `laps` | Optional (default 3). |
| `waypoints` | Closed loop of `[x, z]` in **driving order**, at least 4. A Catmull-Rom spline passes through every point. Keep opposite parts of the track at least `width + 2*grassWidth` apart, or the barrier of one part cuts into the other. |
| `checkpoints` | Waypoint indices of the gates, strictly increasing. `checkpoints[0]` is the **start/finish line**. Use 3-6 gates spread around the loop: a lap only counts if all gates are crossed in order (anti-shortcut). |
| `startGrid` | Optional `[{x, z, heading}]`. Must be just **behind** the start line. Missing slots are generated (staggered 2-wide grid). |

Coordinates: X/Z ground plane, metres, Y up. `heading` radians, forward = `(sin h, cos h)`, so `mesh.rotation.y = heading` for a model facing +Z.

Useful helpers for rendering (B2): `buildTrack(def)` gives `samples` (the centre line, with tangents), `gates`, `grid`, `halfWidth`, `barrierDist`. Road edge = centre ± right × halfWidth, where right = `(-tz, tx)`.

Built-in dev tracks (`test-oval`, `test-kidney`) live in `packages/shared/src/tracks.ts` so everything works before the first JSON track exists. JSON tracks in `tracks/` are listed first, so `track01` becomes the default once it is added.
