# Decisions and debugging evidence

The public product lets a visitor inspect movement without creating an account or uploading footage to a server. It uses a pretrained pose model; no model training or expert golf-coaching validation is claimed.

| Observed problem or requirement | Decision | Evidence |
| --- | --- | --- |
| Normalized video axes have different physical pixel scales | Put both axes in common image-width units before projected geometry. | `lib/kinematics.ts` and aspect-ratio regression tests. |
| A detector retains temporal tracking state between clips | Give every clip its own detector; cache only immutable model/WASM assets. | `lib/vision.ts`; repeated-upload and comparison acceptance. |
| Cancellation can occur while model initialization is pending | Release the eventual detector, stop video work and revoke replaced object URLs. | Lifecycle code and cancellation/retry tests. |
| A follow-through can resemble the top in wrist-height data | Bound the heuristic and provide explicit manual checkpoint controls. | `estimatePhases`; synthetic regressions and the evaluation's remaining example-B failure. |
| Tracking coverage can look like an accuracy score | Separate capture gates from golf-mechanics claims and publish failures. | Four-case measured report and in-app labels. |
| A public demo should not require a paid inference endpoint | Run pose inference locally and deny remote coaching in production. | Production proxy and API-denial acceptance. |

The measured set deliberately includes distant framing and no-person input. It also records a top-candidate miss in a clip with full core-joint coverage. That is evidence for human review, not a reason to equate coverage with correctness.

JD Levine owns the project direction and public release scope. Codex assisted implementation, verification and documentation. The recorded benchmarks describe this code and environment; customer adoption, personal debugging ownership and coaching benefit require separate evidence.
