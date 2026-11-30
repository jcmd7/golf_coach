# Engineering notes

## Capture quality and geometry

The report checks decoded media, at least 12 ordered samples, at least 70% shoulders/hips/knees/ankles coverage, a complete lift/recovery cycle with plausible checkpoint timing, and finite head/hip/torso readings. A pass is not scientific validation.

The detector samples roughly nine frames per second, capped at 120 over 18 seconds. Each clip owns strictly increasing source-time timestamps and a fresh detector; model bytes are reused. Cancellation releases video resources, and a late-initializing detector is closed.

Geometry uses common image-width units for both axes, preserving projected angles across aspect ratios. Invalid dimensions suppress readings. The checkpoint heuristic uses the available visible wrist(s), finds the first substantial lift, and requires 75% recovery of that observed lift before choosing the first low-hand peak. This avoids requiring an exact return to the address baseline and excludes a later follow-through. Missing cycles and top-to-impact gaps over three seconds require review. Manual edits are recorded separately. It does not detect the club or contact.

## Public/local boundary

The production proxy rejects API paths with `REMOTE_COACHING_DISABLED` before the coaching handler runs. The production UI omits the AI button. A deployed provider key alone cannot activate paid calls.

The optional server integration remains available for code inspection and explicitly enabled local development. It is not a production service: authentication, quotas, request bounds, cost controls and output evaluation are still needed before any future public implementation. Do not configure provider credentials for this public demo.

## Browser checks

The suite builds a local production server and runs actual MediaPipe inference. WASM and the model are served from the app’s versioned `/vision/v1/` directory. The build checks all pinned asset hashes. Tests use these real bytes, without substituting model outputs. The Apache 2.0 license and source notice accompany the assets; the connection CSP permits only the application origin. Preserve the trusted proxy/CA configuration for downloads; certificate checks are not disabled.

Options:

- `FAIRWAY_MODEL_PATH`: an existing model matching the pinned checksum.
- `PLAYWRIGHT_CHROMIUM_EXECUTABLE`: installed Chromium path.
- `FAIRWAY_POSE_VIDEO`: permitted footage overriding the included positive-pose example.
- `FAIRWAY_TEST_DELEGATE=CPU`: CPU checks instead of the production GPU default. CI runs the full CPU suite and a separate default-GPU example/checkpoint check.

Mobile Chromium emulates viewport/touch. Physical Android/iOS and other browser engines are separate work. Default CI inputs are bundled licensed footage and browser-generated synthetic video, with no private user data.

Example results: [analysis screenshot](screenshots/analysis.png) and [comparison screenshot](screenshots/comparison.png). These show real inference on the credited CC0 sample; they are illustrative captures, not calibrated ground truth.

## Deployment

Existing target: Vercel project `fairway-ai-golf-coach`, https://fairway-ai-golf-coach.vercel.app.
Source: https://github.com/jcmd7/golf_coach.

Install with `npm ci`, build with `npm run build`, use the supported Node runtime. Core functionality requires no database, API key or new paid service. Hosting/bandwidth remain subject to account limits and usage.

Before release, verify the exact commit, CI/build, public file inventory, attribution, API denial, unauthenticated access, example analysis and comparison. Git integration can build protected previews for review. Production publication is a separate release decision.

## Next useful work

Physical-device acceptance, broader annotated swings, worker-based inference, manual address selection and an expert-reviewed drill/evaluation set. Add accounts/persistence only for a concrete product need.

## Reproducible evaluation

The [four-case GPU and CPU study](evaluation/README.md) uses three licensed real clips from two recordings plus a synthetic negative control. It records cold-page/local-asset and warm-page timings, capture coverage, input/model/source hashes and unblinded Codex visual-reference comparisons. The earlier checkpoint miss is preserved alongside the corrected development regressions. No expert annotation or user-feedback result is claimed. Run `npm run evaluate`; report/source integrity is checked in the Node suite.
