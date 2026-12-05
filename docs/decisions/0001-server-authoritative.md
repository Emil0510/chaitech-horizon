# ADR-0001: Server-authoritative simulation
**Status:** accepted
**Decision:** Server runs the race sim; clients send inputs only.
**Why:** Simple consistent truth for laps/finish, prevents desync disputes, cheating irrelevant but architecture clean.
**Cost:** Needs prediction for responsive own car.
