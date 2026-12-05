# Glossary
- **Tick**: one fixed-step server simulation update.
- **Snapshot**: server state broadcast to clients.
- **Prediction**: client simulating own input before server confirms.
- **Reconciliation**: correcting predicted state using server state + replaying unacked inputs.
- **Interpolation**: rendering remote entities slightly in the past between snapshots.
- **Checkpoint/Gate**: ordered trigger line used for lap validation.
- **ADR**: architecture decision record.
