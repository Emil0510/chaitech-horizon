# Dev A: Server, Netcode, Shared Simulation

Folders: `packages/server`, `packages/shared`.
Goal: authoritative, deterministic race simulation that Dev B's client can predict against.

## A0 Scaffold + contract (BLOCKS Dev B, do first)
- [x] npm workspaces root, `tsconfig.base.json`, ESLint/Prettier, scripts `dev`, `build`, `test`
- [x] `packages/shared`, `packages/server` skeletons (Dev B creates `packages/client` skeleton in B0)
- [x] Root `npm run dev` runs server + client together (concurrently)
- [x] Contract files: `protocol.ts`, `types.ts`, `track.ts`, `physics.ts` stub
- [x] Socket.IO server on :3000, CORS for Vite origin and LAN, `hello` round-trip
- [x] CODEOWNERS file, PR template (replace the @DEV_A_GITHUB / @DEV_B_GITHUB placeholders)
- Done when: Dev B can import `@chaitech/shared` and connect a socket.

## A1 Car physics (shared)
- [x] `stepCar` arcade model: accel, brake, drag, speed-scaled steering, grip/drift
- [x] Off-track drag using track distance query
- [x] Constants in `shared/src/constants.ts` (tunable in one place)
- [x] Unit tests (Vitest): deterministic, same inputs give same state
- Done when: headless test drives a car around the track.

## A2 Track logic (shared)
- [x] Spline sampling from `TrackDef` waypoints (Catmull-Rom), nearest-point query
- [x] Track edge barrier / clamp
- [x] Ordered checkpoint gates, lap counting, anti-shortcut
- [x] Race position ranking (laps, checkpoint, distance)
- [x] Tests with a sample track
- Done when: simulated car completes 3 laps and is ranked correctly.

## A3 Rooms + game loop (server)
- [x] `RoomManager`: create/join by 4-letter code, max 4, name validation, leave/disconnect handling
- [x] `Room` phases: lobby, countdown, racing, finished
- [x] Fixed 60 Hz tick, input queue per player (by `seq`)
- [x] Snapshot broadcast 20 Hz with `lastAckSeq`
- [x] Start grid positions, countdown lock
- Done when: 2 clients move cars on server, both see snapshots.

## A4 Netcode support
- [x] Input validation/clamping (throttle/steer range, rate limit)
- [x] Dev flag `FAKE_LATENCY=80 JITTER=30 LOSS=0.02` applied server-side to sockets
- [x] Car-car collision (circle push-apart)
- [ ] Help Dev B tune prediction/reconciliation (`replayInputs` helper is ready; tuning needs the client, B4)
- Done when: playable with fake latency, no rubber-banding storms.

## A5 Race flow
- [x] Finish detection, finish order, lap times, 30 s timeout after first finisher
- [x] Results payload, host restart, return to lobby
- [x] Host migration or room close if host leaves
- [ ] Reconnect during lobby (optional, not done)
- Done when: full race loop repeats without server restart.

## A6 Hardening + polish
- [x] Tick-time metrics log, memory leak check with 10 rooms
- [x] Second track support check, per-room track select
- [x] Optional: simple bots using same `stepCar` (`room:addBot`)
- [x] README run instructions for LAN play

## A7 Crash damage (added, ADR-0006)
- [x] Damage zones + detachable parts, damage from barrier and car-car hits, per-source cooldown
- [x] Handling gets worse with damage (top speed, accel, grip, steering pull); repaired each race
- [x] `crash` / `part-detached` events, damage in snapshots
- [x] Deterministic falling debris (`stepDebris`): tumble, bounce, slide, lie flat, 15 s lifetime
- [ ] Dev B: car model with named part meshes, debris rendering, crash sound/sparks (see netcode.md)

## Needs from Dev B
Track JSON (B2), feedback on feel (B1/B4), review on any `shared` change.
