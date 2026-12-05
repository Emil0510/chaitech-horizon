# ADR-0004: Custom arcade physics, no physics engine
**Status:** proposed
**Decision:** Hand-written car model in `shared`, circle-circle collisions.
**Why:** Deterministic, tiny, identical on client and server, easy to tune feel.
**Revisit if:** we add ramps, ragdoll, or complex collisions.
