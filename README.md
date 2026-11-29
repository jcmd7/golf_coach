# Fairway AI · Golf Swing Lab

A browser-based computer vision application for inspecting golf swings. MediaPipe runs on local video to render body landmarks and motion traces, estimate editable checkpoints, and compare two clips using camera-relative 2D measurements.

**[Open the live demo](https://fairway-ai-golf-coach.vercel.app)** · [Engineering notes](docs/ENGINEERING.md) · [Example footage](public/examples/ATTRIBUTION.md) · [Security review](docs/SECURITY-REVIEW.md)

![Fairway AI analyzing the bundled example swing](docs/screenshots/analysis.png)

## Try it in a minute

1. Select **Try example swing**. The example runs through the real pose model; results are not a prerecorded simulation.
2. Scrub the video, toggle overlays, and inspect the estimated top and impact candidate. Both markers can be corrected.
3. Select **Compare swings → Try reference example** to analyze a second clip and jump to corresponding checkpoints.
4. Optionally upload your own face-on MP4, MOV or WebM. Video processing stays in your browser.

No account, database or API key is required. Model initialization takes a moment on first use. Public builds make no paid AI requests.

## Engineering demonstrated

- **Computer vision:** video decoding, sampled pose inference, GPU/CPU handling and detector cleanup.
- **Frontend:** canvas/video synchronization, playback, cancellation, retry states and responsive comparison.
- **Numerical reasoning:** aspect-ratio-correct 2D geometry and shoulder-width-normalized movement.
- **Verification:** capture-quality exports, synthetic regressions and browser tests using the actual WASM/model.
- **Privacy:** no video-upload service, reusable sample footage, blocked SDK usage telemetry and production API denial.

**Stack:** TypeScript, Next.js, React, MediaPipe Tasks Vision, Canvas 2D, Node tests and Playwright.

## Architecture

```mermaid
flowchart LR
  A[Local video or bundled example] --> B[Browser video decoder]
  B --> C[MediaPipe Pose Landmarker]
  C --> D[33 landmarks per sample]
  D --> E[Checkpoint heuristics and 2D metrics]
  D --> F[Canvas overlays and playback]
  E --> G[Comparison, local notes and JSON report]
```

Next.js serves the interface and example files. Inference runs on the visitor's device. Model/WASM downloads are needed on first use. Each clip has an independent detector; immutable assets are cached. Refreshing clears the session.

## Run locally

Use the Node version in `.nvmrc` (Node 22.18+ required).

```sh
nvm use
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Production: `npm run build && npm start`.

## Verify

```sh
npm test
npm run typecheck
npm run build
npx playwright install chromium
npm run test:e2e
```

Tests cover geometry, missing landmarks, higher follow-through, repeated uploads, comparison, cancellation, download recovery, invalid video, overlays, checkpoint edits, telemetry blocking and production API denial. Browser tests use the real CPU pose engine with bundled licensed footage in desktop/mobile-sized Chromium.

`FAIRWAY_POSE_VIDEO=/absolute/path/clip.mp4` selects another permitted local clip. Weights and test captures remain ignored. See [engineering notes](docs/ENGINEERING.md) for browser/model overrides.

## Decisions and limits

- **On-device processing** avoids a video-storage backend and server inference costs; performance depends on the browser/device. Synchronous inference can still delay the main thread.
- **2D geometry** accounts for image aspect ratio, not camera calibration or 3D biomechanics. Perspective and occlusion affect measurements.
- **Heuristic checkpoints** separate the first wrist lift/return from follow-through. An impact candidate is not verified club/ball contact; partial/ambiguous clips use a looser fallback.
- **Local practice notes** expose their measured inputs. Coaching thresholds are not expert-validated; maximum movement includes the entire clip.
- **Bounded sampling:** up to 120 samples within the first 18 seconds, so actual impact can be missed. MOV support depends on its codec.
- **Optional LLM integration** remains inspectable in `app/api/coach/route.ts` for explicitly enabled local development. Production blocks that endpoint before its handler; the public demo does not offer live LLM coaching.

A passing capture gate means usable tracking and finite measurements, not swing quality, coaching accuracy or shot outcome. Physical devices and a broader expert-labelled video set require separate acceptance.

## Privacy and examples

User clips remain local object URLs and are released when replaced. No swing history is stored. The connection policy blocks SDK usage logging while allowing model/WASM downloads; those downloads still make ordinary network requests.

Public examples are adapted from a **CC0** Wikimedia Commons recording. Creator, source intervals and transformations are documented in [ATTRIBUTION.md](public/examples/ATTRIBUTION.md). No athlete/uploader endorsement is implied. User uploads are not distributed with the application.

## Review and maintenance

A dated [security review](docs/SECURITY-REVIEW.md) records the exact scope, dependency/secret checks and live API denial. Run `bash scripts/check-secrets.sh` and `npm audit` before release. CI scans the full committed tree and checked-out history using pinned, checksum-verified Gitleaks. The script downloads Linux x86-64 tooling when needed; other platforms require Gitleaks 8.30.1 installed.

Implementation and documentation were developed with Codex assistance. The engineering evidence is the inspectable code, measured limits and reproducible tests above; no model training or expert coaching validation is claimed. See [security guidance](SECURITY.md).

## License

Application code: [MIT](LICENSE). Example footage: CC0, documented separately. Third-party packages/models retain their own licenses and conditions.
