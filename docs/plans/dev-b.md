# Dev B: Client, Rendering, UI, Track Art

Folders: `packages/client`, `assets/`, `tracks/`.
Goal: good-looking, responsive 3D game in the browser.

## B0 Client scaffold
- [ ] `packages/client`: Vite + TS + Three.js, imports `@chaitech/shared`
- [ ] Dev server on :5173 with `--host` for LAN, socket connects to `location.hostname:3000`
- [ ] Basic app shell: scenes/screens switcher (landing, lobby, race, results)
- Done when: page opens and logs `hello` from the server (needs A0).

## B1 Offline driving (no server needed)
- [ ] Three.js scene: ground, lights, sky/fog, resize handling
- [ ] Load Kenney car glTF (credit in README), colour per player slot
- [ ] Keyboard input sampler (WASD/arrows) producing `InputFrame`
- [ ] Drive with shared `stepCar` locally
- [ ] Chase camera with smoothing, speed-based FOV
- Done when: a car drives around a plain plane, feels fun. Report feel feedback to Dev A.

## B2 Track
- [ ] Author `tracks/track01.json` (waypoints, width, checkpoints, start grid) per `TrackDef`
- [ ] Build track ribbon mesh from spline (road, edges/kerbs, grass)
- [ ] Props from Kenney (trees, barriers), keep low-poly
- [ ] Debug overlay: show checkpoints, waypoints, collision edge (toggle key)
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

## Needs from Dev A
Contract (A0), `stepCar` (A1), checkpoint logic (A2), snapshots (A3), fake latency (A4).
