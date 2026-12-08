# Gameplay

## Flow
1. Landing: enter name, create room or join with 4-letter code.
2. Lobby: list of players, host presses Start (min 1, solo allowed for testing).
3. Countdown 3-2-1 (inputs locked).
4. Race: 3 laps, first to finish wins. Others finish after; 30s timeout after first finisher.
5. Results screen: positions + lap times. Host can Restart.

## Controls
- W / Up: accelerate, S / Down: brake/reverse
- A/D or Left/Right: steer
- Space: handbrake (optional v1.1)

## Car model (arcade)
- Physics on 2D ground plane (x, z, heading, speed). 3D is render-only.
- Params: maxSpeed, accel, brakeDecel, drag, turnRate (scales with speed), grip/drift factor.
- Car-car collision: simple circle push-apart.
- Crash damage (ADR-0006): hitting a car or the barrier harder than ~4 m/s damages the side that hit
  (front / rear / left / right). Worn-out parts come off: bumpers, hood, trunk, doors, mirrors.
  Each crash makes the car worse: lower top speed and acceleration (front damage), less grip,
  and it pulls to the damaged side. Every race starts with a repaired car.
- Loose parts fall realistically: they keep the car's momentum, tumble, hit the ground, bounce,
  slide and come to rest lying flat. They disappear 15 s after coming off (fade over the last 1 s).
  Visual only: cars drive through them.
- Off-track: heavy drag (grass), no hard walls except track-edge barriers.

## Track
- Defined as ordered waypoint loop (Catmull-Rom spline) + width.
- Checkpoints = gates along spline; lap counts only when all gates passed in order (anti-shortcut).
- One hand-made track for v1. Track data = JSON, shared by client and server.

## Positions
Rank by (laps, next checkpoint index, distance to next checkpoint).
