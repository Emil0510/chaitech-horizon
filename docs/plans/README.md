# Team Plan: 2 Developers

| Dev | Area | Owns |
|---|---|---|
| **Dev A** | Server, netcode, shared simulation | `packages/server`, `packages/shared` |
| **Dev B** | Client, rendering, UI, track art | `packages/client`, `assets/`, `tracks/*.json` |

Plans: [Dev A](dev-a.md) · [Dev B](dev-b.md)

## Why this split
Almost no shared files, so few merge conflicts. Only contact point is the **contract** in `packages/shared` (types, protocol events, track JSON schema). Dev A owns it, Dev B reviews every change to it.

## Contract (agree first, before M1)
Dev A pushes in step A0 (target: first day):
- `shared/src/protocol.ts`: event names + payload types (see [netcode](../netcode.md))
- `shared/src/types.ts`: `CarState`, `InputFrame`, `Snapshot`, `RoomState`
- `shared/src/track.ts`: `TrackDef` schema (waypoints, width, checkpoints, start grid)
- `shared/src/physics.ts`: `stepCar(state, input, dt, track)` (stub first, real later)

Dev B codes against these from the start, uses offline mode (no server) until Dev A's server is ready.

## Git workflow
- `main` always runs. No direct pushes, PR only, 1 approval from the other dev.
- Branch names: `a/<topic>` and `b/<topic>`, e.g. `a/room-manager`, `b/chase-camera`.
- Small PRs (under ~400 lines). Squash merge.
- Commit style: `feat:`, `fix:`, `docs:`, `chore:`.
- Touching the other dev's folder: ask first, or keep it to a tiny PR.
- Changing `shared`: Dev B must approve.
- Daily 10-min sync: what's done, what blocks, any contract change.

## Integration checkpoints
| When | Check |
|---|---|
| After A0 + B0 | Both run `npm run dev`, client connects to server, "hello" event round-trips |
| After A3 + B3 | 2 browser tabs see each other's cars move (no prediction yet) |
| After A4 + B4 | Playable with fake latency, prediction feels OK |
| After A5 + B5 | Full race: lobby to results |

## Definition of done (any task)
Runs on `npm run dev`, no TS errors, manually tested in 2 tabs when networked, docs updated if behaviour/contract changed.
