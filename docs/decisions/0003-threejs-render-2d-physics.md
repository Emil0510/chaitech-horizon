# ADR-0003: Three.js rendering, 2D-plane physics
**Status:** accepted
**Decision:** Render in 3D with Three.js; simulate only (x, z, heading, speed).
**Why:** User wants 3D look. Flat-ground arcade driving doesn't need 3D physics; keeps sim deterministic and netcode small.
**Cost:** No jumps/ramps/hills in v1.
