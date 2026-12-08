# ADR-0006: Arcade crash damage with falling debris
**Status:** accepted (requested by the team after v1 planning; v1 non-goal "damage" dropped)
**Decision:**
- Server-authoritative damage per zone (front/rear/left/right) from barrier and car-car hits above ~4 m/s, with a 300 ms per-source cooldown so scraping is not a crash every tick.
- 8 detachable parts (`CAR_PARTS` in `shared/src/damage.ts`). Part health is sent in snapshots; detached parts become debris.
- Damage degrades handling (`handlingFromDamage`): top speed, acceleration, grip, steering pull. Capped so a wreck stays drivable. Repaired at every race start.
- Debris is simulated on each client with the deterministic `stepDebris` (gravity, bounce, friction, tip over to lie flat, barrier), starting from the state in `part-detached`. It disappears after 15 s.
**Why:** Visible, satisfying crashes without a 3D physics engine. Simulating debris on clients from one start state keeps every screen identical with zero extra network traffic.
**Cost:** Cars drive through debris (it is not an obstacle). Prediction must use the damaged handling from snapshots. Collisions are still server-only, so a crash corrects the predicted car.
**Revisit if:** debris should block cars, or parts should deform the collision shape.
