# ADR-0002: Node + Socket.IO + TypeScript
**Status:** accepted
**Decision:** Node server with Socket.IO over WebSocket; TS everywhere; npm workspaces.
**Why:** Same language client/server enables shared physics code; Socket.IO gives rooms + reconnects for free; trivial on localhost.
**Alternatives:** Colyseus (more framework than needed), Godot (separate server needed).
