# Netcode

Model: **server-authoritative with client-side prediction for own car, interpolation for others.**

## Messages (Socket.IO events)
| Event | Dir | Payload |
|---|---|---|
| `room:create` | C->S | `{name}` -> ack `{code}` |
| `room:join` | C->S | `{code, name}` -> ack ok/err |
| `room:start` | C->S | host only |
| `room:state` | S->C | lobby players, phase |
| `input` | C->S | `{seq, throttle, steer, brake}` per client tick |
| `snapshot` | S->C | `{tick, lastAckSeq, cars:[{id,x,z,heading,speed,lap,cp}]}` |
| `race:event` | S->C | countdown, lap, finish |

## Prediction
1. Client applies input locally using shared physics step, stores `(seq, input, state)`.
2. On snapshot, take `lastAckSeq`, reset own car to server state, re-apply unacked inputs.
3. If error small, smooth correct over a few frames; if large, snap.

## Interpolation
Buffer last ~3 snapshots per remote car, render at `now - 100ms`, lerp position, slerp heading.

## Localhost note
Latency ~0 ms on localhost, so prediction bugs hide. Add a dev flag to inject fake latency/jitter/loss (e.g. 80 ms +- 30, 2% loss) to test properly.

## Tick rates (starting values, tune later)
physics 60 Hz, snapshots 20 Hz, input send 60 Hz (batched).
