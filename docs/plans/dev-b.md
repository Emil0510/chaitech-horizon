# Dev B: Client, Rendering, UI, Track Art

Folders: `packages/client`, `assets/`, `tracks/`.
Goal: good-looking, responsive 3D game in the browser.

## B0 Client scaffold
- [x] `packages/client`: Vite + TS + Three.js (uses `src/shared-stub` until `@chaitech/shared` lands)
- [x] Dev server on :5173 with `--host` for LAN, socket connects to `location.hostname:3000`
- [x] Basic app shell: scenes/screens switcher (landing, lobby, race, results)
- Done when: page opens and logs `hello` from the server (needs A0).

## B1 Offline driving (no server needed)
- [x] Three.js scene: ground, lights, sky/fog, resize handling
- [x] Load Kenney car glTF (credit in README), colour per player slot (palette block recoloured per slot)
- [x] Keyboard input sampler (WASD/arrows) producing `InputFrame` (steer ramps in/out)
- [x] Drive with `stepCar` locally: *temporary copy in `client/src/sim/tempPhysics.ts`, swap for shared A1*
- [x] Chase camera with smoothing, speed-based FOV
- Done when: a car drives around a plain plane, feels fun. Report feel feedback to Dev A.

## B2 Track
- [x] Author `tracks/track01.json` (waypoints, width, checkpoints, start grid) per `TrackDef`
- [x] Build track ribbon mesh from spline (road, edges/kerbs, grass, barrier walls, start line)
- [x] Props from Kenney (nature-kit trees, bushes, rocks, instanced), keep low-poly
- [x] Debug overlay: show checkpoints, waypoints, collision edge (toggle with the backquote key)
- Done when: Dev A can load the same JSON in tests and in server.

## B3 Networked rendering
- [ ] Landing screen: name, create room, join by code, error toasts
- [ ] Lobby screen: player list, host Start button, copy room code
- [ ] Snapshot buffer + interpolation for remote cars (~100 ms behind)
- [ ] Own car initially from raw snapshots (prediction comes in B4)
- Done when: 2 tabs see each other drive.

## B4 Prediction
- [ ] Input sequence numbers, pending-input buffer
- [ ] Reconciliation: reset to server state at `lastAckSeq`, replay unacked inputs
- [ ] Smooth error correction, snap on large error
- [ ] Debug HUD: ping, error magnitude, snapshot rate
- [ ] Test with Dev A's fake latency flag
- Done when: own car feels instant at 80 ms +- 30 ms.

## B5 Race UI
- [ ] HUD: lap x/3, position, speed, race timer
- [ ] Countdown 3-2-1 overlay, "GO"
- [ ] Wrong-way warning
- [ ] Results screen: positions, lap times, Restart (host)
- [ ] Disconnect/lost-connection overlay
- Done when: full race flow playable end to end.

## B6 Polish
- [ ] Minimap
- [ ] Engine/skid/collision sounds (free CC0 SFX), mute toggle
- [ ] Skid marks, dust/tyre smoke particles, car tilt on turns
- [ ] Name tags above cars
- [ ] Second track
- [ ] Performance: 60 fps on laptop, check draw calls

## B1 notes for Dev A (contract + feel)
- `CarState` needs `lateral` (sideways velocity) for drift; added to the client stub. Please add it to `shared/src/types.ts`.
- `TrackDef` in the stub has a `grid` block (`firstRowOffset`, `rowSpacing`, `columnOffset`); `tracks/track01.json` uses it.
- Spline: uniform Catmull-Rom, 16 samples per waypoint segment; checkpoint gate i sits at sample `checkpoints[i] * 16`. Client mesh uses this, so server must sample the same way or gates and edges won't line up.
- Temp physics tunables in `client/src/sim/tempPhysics.ts` (`CAR`) feel OK as a starting point: 40 m/s top speed, 18 m/s² accel, grip 8/s, 6 m grass before the barrier. Feel free to copy into `shared/src/constants.ts`.

## Car choice (contract request)
Players pick a car on the landing screen (`client/src/render/carModels.ts`: muscle, saloon, sport-sedan, offroader, formula). Cosmetic only, same physics. For B3, please add `car: string` to `PlayerInfo` and accept it in `room:create` / `room:join` so other players see the right model.

## Needs from Dev A
Contract (A0), `stepCar` (A1), checkpoint logic (A2), snapshots (A3), fake latency (A4).
