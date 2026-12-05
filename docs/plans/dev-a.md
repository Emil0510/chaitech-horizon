# Dev A: Server, Netcode, Shared Simulation

Folders: `packages/server`, `packages/shared`.
Goal: authoritative, deterministic race simulation that Dev B's client can predict against.

## A0 Scaffold + contract (BLOCKS Dev B, do first)
- [ ] npm workspaces root, `tsconfig.base.json`, ESLint/Prettier, scripts `dev`, `build`, `test`
- [ ] `packages/shared`, `packages/server` skeletons (Dev B creates `packages/client` skeleton in B0)
- [ ] Root `npm run dev` runs server + client together (concurrently)
- [ ] Contract files: `protocol.ts`, `types.ts`, `track.ts`, `physics.ts` stub
- [ ] Socket.IO server on :3000, CORS for Vite origin and LAN, `hello` round-trip
- [ ] CODEOWNERS file, PR template
- Done when: Dev B can import `@chaitech/shared` and connect a socket.

## A1 Car physics (shared)
- [ ] `stepCar` arcade model: accel, brake, drag, speed-scaled steering, grip/drift
- [ ] Off-track drag using track distance query
- [ ] Constants in `shared/src/constants.ts` (tunable in one place)
- [ ] Unit tests (Vitest): deterministic, same inputs give same state
- Done when: headless test drives a car around the track.

## A2 Track logic (shared)
- [ ] Spline sampling from `TrackDef` waypoints (Catmull-Rom), nearest-point query
- [ ] Track edge barrier / clamp
- [ ] Ordered checkpoint gates, lap counting, anti-shortcut
- [ ] Race position ranking (laps, checkpoint, distance)
- [ ] Tests with a sample track
- Done when: simulated car completes 3 laps and is ranked correctly.

## A3 Rooms + game loop (server)
- [ ] `RoomManager`: create/join by 4-letter code, max 4, name validation, leave/disconnect handling
- [ ] `Room` phases: lobby, countdown, racing, finished
- [ ] Fixed 60 Hz tick, input queue per player (by `seq`)
- [ ] Snapshot broadcast 20 Hz with `lastAckSeq`
- [ ] Start grid positions, countdown lock
- Done when: 2 clients move cars on server, both see snapshots.

## A4 Netcode support
- [ ] Input validation/clamping (throttle/steer range, rate limit)
- [ ] Dev flag `FAKE_LATENCY=80 JITTER=30 LOSS=0.02` applied server-side to sockets
- [ ] Car-car collision (circle push-apart)
- [ ] Help Dev B tune prediction/reconciliation (shared replay helper if needed)
- Done when: playable with fake latency, no rubber-banding storms.

## A5 Race flow
- [ ] Finish detection, finish order, lap times, 30 s timeout after first finisher
- [ ] Results payload, host restart, return to lobby
- [ ] Host migration or room close if host leaves
- [ ] Reconnect during lobby (optional)
- Done when: full race loop repeats without server restart.

## A6 Hardening + polish
- [ ] Tick-time metrics log, memory leak check with 10 rooms
- [ ] Second track support check, per-room track select
- [ ] Optional: simple bots using same `stepCar`
- [ ] README run instructions for LAN play

## Needs from Dev B
Track JSON (B2), feedback on feel (B1/B4), review on any `shared` change.
