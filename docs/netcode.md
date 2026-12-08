# Netcode

Model: **server-authoritative with client-side prediction for own car, interpolation for others.**

Typed contract: `packages/shared/src/protocol.ts` (`ClientToServerEvents`, `ServerToClientEvents`, `EV` names). Types: `packages/shared/src/types.ts`.

## Messages (Socket.IO events)
| Event | Dir | Payload |
|---|---|---|
| `hello` | C->S | `{protocolVersion}` -> ack `{ok, protocolVersion, serverTime, tickRate, snapshotRate}` |
| `time:ping` | C->S | `clientTime` -> ack `{clientTime, serverTime}` (ping / clock offset) |
| `tracks:list` | C->S | ack `TrackInfo[]` |
| `room:create` | C->S | `{name, trackId?}` -> ack `{ok, code, playerId, room}` |
| `room:join` | C->S | `{code, name}` -> ack `{ok, code, playerId, room}` or `{ok:false, error, message}` |
| `room:leave` | C->S | ack `{ok}` |
| `room:start` | C->S | host only, lobby only |
| `room:restart` | C->S | host only, finished only -> back to lobby |
| `room:setTrack` | C->S | `{trackId}` host only, lobby only |
| `room:addBot` / `room:removeBot` | C->S | host only, lobby only |
| `input` | C->S | `InputFrame` or `InputFrame[]` (max 10) `{seq, throttle, brake, steer}`, no ack |
| `room:state` | S->C | `RoomState` `{code, hostId, phase, trackId, laps, players[], tracks[]}` on every change |
| `snapshot` | S->C | `{tick, serverTime, phase, raceTimeMs, lastAckSeq, cars:[{id,x,z,heading,speed,slip,lap,cp,place,finished,damage,condition}]}` at 20 Hz |
| `race:event` | S->C | `countdown {value}`, `go`, `lap {playerId, lap, lapTimeMs}`, `finish {playerId, place, totalTimeMs}`, `timeout-started {endsInMs}`, `results {results}`, `player-left`, `crash {playerId, with, zone, speed, severity, x, z}`, `part-detached {playerId, debris, raceTimeMs}` |

Error codes (`ErrorCode`): `INVALID_NAME`, `INVALID_CODE`, `ROOM_NOT_FOUND`, `ROOM_FULL`, `NAME_TAKEN`, `RACE_IN_PROGRESS`, `ALREADY_IN_ROOM`, `NOT_IN_ROOM`, `NOT_HOST`, `WRONG_PHASE`, `UNKNOWN_TRACK`, `NOT_ENOUGH_PLAYERS`, `BAD_REQUEST`. Each comes with a human `message` for toasts.

`playerId` is your socket id: find your own car in `snapshot.cars` with it. `lastAckSeq` is per receiving player.

## Server input handling (input-driven)
- Every `input` frame = exactly one physics step of `TICK_DT`, applied in `seq` order. This is the same thing the client prediction does, so own-car prediction matches the server exactly (apart from collisions).
- No frame this tick = the car is not stepped (the server never guesses input, so no false corrections).
- If the client gets ahead (burst after a lag spike), the server applies extra frames per tick (up to 3) to catch up.
- Frames with `seq <= last received` are ignored. Rate limit 120 frames/s (burst 40), extra frames dropped. Queue capped at 30: overflow is dropped and acked.
- Outside `racing` (lobby, countdown, finished) frames are acked and discarded: the car stays on the grid.

## Prediction (client, B4)
1. Each client tick (60 Hz): sample input, `seq++`, `state = stepCar(state, input, TICK_DT, track)`, store `{seq, input}`, send (batch 2-3 frames is fine).
2. On snapshot: drop stored inputs with `seq <= lastAckSeq`, take own car from the snapshot, `replayInputs(serverCar, remaining, TICK_DT, track)`.
3. If the error to the current prediction is small, smooth it out over a few frames; if large (> ~3 m), snap.
Only predict during `racing`.

## Damage and debris (client, see ADR-0006)
- Prediction must use the car's damaged handling: `stepCar(state, input, TICK_DT, track, handlingFromDamage(myCar.damage))`, same for `replayInputs`.
- Car model: hide the mesh of `CAR_PARTS[i]` when `damage.parts[i] <= 0`; dent/bend the rest by `1 - damage.parts[i]`.
- `crash`: sound, camera shake, sparks at `x, z`, scaled by `severity`.
- `part-detached`: spawn a box of `CAR_PARTS[i].size` from `debris`, call `stepDebris(d, TICK_DT, track)` every client tick,
  render with `mesh.rotation.set(pitch, yaw, roll, 'YXZ')` and opacity `debrisOpacity(d)`, remove when `isDebrisExpired(d)` (15 s).
  If the event arrives late, `advanceDebris(d, raceTimeNow - raceTimeMs, TICK_DT, track)` first.

## Interpolation
Buffer the last ~3 snapshots per remote car, render at `now - INTERPOLATION_DELAY_MS` (100 ms), lerp position, slerp heading.

## Fake latency (dev flag)
Latency is ~0 ms on localhost, so prediction bugs hide. Start the server with:

```bash
FAKE_LATENCY=80 JITTER=30 LOSS=0.02 npm run dev
```

PowerShell: `$env:FAKE_LATENCY=80; $env:JITTER=30; $env:LOSS=0.02; npm run dev`

- `FAKE_LATENCY` is round-trip ms (half added each way), `JITTER` +- ms, `LOSS` 0..1.
- Message order is kept per direction (like TCP).
- Loss drops only snapshots and inputs. Room events and acks are never dropped (Socket.IO is TCP, real loss shows up as delay).

## Tick rates
physics 60 Hz, snapshots 20 Hz, input send 60 Hz (batched). All in `packages/shared/src/constants.ts`.
