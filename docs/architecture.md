# Architecture

## Layout (planned)
```
chaitech-horizon/
  packages/
    shared/   types, constants, track data, car physics step (pure TS, no DOM/Node APIs)
    server/   Node + Socket.IO, rooms, game loop
    client/   Vite + Three.js, input, rendering, prediction
  docs/
```
npm workspaces. `shared` imported by both sides so server and client run the SAME physics step.

## Server
- `RoomManager`: create/join by 4-letter code, max 4 players.
- `Room`: state machine `lobby -> countdown -> racing -> finished`.
- Fixed tick loop 60 Hz physics, snapshot broadcast 20-30 Hz.
- Server owns truth: positions, laps, checkpoints, finish order.

## Client
- Render loop (requestAnimationFrame) separate from network ticks.
- Input sampler -> sends input frames to server + applies locally (prediction).
- Remote cars: interpolated between snapshots (~100 ms behind).
- Three.js scene: low-poly cars (boxes/simple glTF), ground plane, track ribbon mesh from spline, chase camera.
- HUD in plain DOM overlay: lap, position, speed, countdown.

## Why Three.js not Canvas 2D
Chosen for visual impact. Cost: heavier render code, but physics stays 2D so netcode/sim complexity unchanged. See ADR-0003.

## Local run
Server serves nothing but socket; Vite dev server serves client. LAN: Vite `--host`, client connects to `window.location.hostname:3000`.
