# Fairway AI · Golf Swing Lab

[![Checks](https://github.com/jcmd7/golf_coach/actions/workflows/ci.yml/badge.svg)](https://github.com/jcmd7/golf_coach/actions/workflows/ci.yml)
**[Try the live demo](https://fairway-ai-golf-coach.vercel.app/)** · [Measured evaluation](docs/evaluation/README.md)

Inspect a golf swing frame by frame: run pose inference on your device, view movement overlays, correct estimated checkpoints, and compare two clips. Local processing avoids a video-storage backend and a provider-key requirement.

![Fairway AI analyzing licensed example footage](docs/screenshots/analysis.png)

## Try it in a minute

1. Select **Try example swing** to run the real pose model.
2. Scrub the video, toggle overlays, and inspect the top/impact candidates. Use **Mark top here** or **Mark impact here** to correct them.
3. Select **Compare swings → Try reference example** and compare corresponding checkpoints.

No account or API key is required. User videos remain local to the browser. Model/WASM assets download on first use; the public build blocks paid coaching calls.

## Engineering demonstrated

- Real video decoding, MediaPipe inference, GPU/CPU handling and per-clip detector cleanup.
- Synchronized canvas/video overlays, comparison, cancellation and retry states.
- Aspect-ratio-correct projected geometry and transparent heuristic checkpoints.
- Automated browser acceptance plus reproducible four-case GPU and CPU evaluations, with checkpoint regressions and negative controls.

**Stack:** TypeScript, Next.js, React, MediaPipe Tasks Vision, Canvas 2D and Playwright.

## What the evaluation found

Both face-on examples now place Top and estimated Impact within the broad development reference intervals on CPU and software GPU. The previous follow-through/checkpoint failure is preserved in the report. The distant recording and no-person control both need review. The [report](docs/evaluation/README.md) includes all measured cases, exact source/model/input hashes, timing conditions and the non-expert annotation limits.

These are uncalibrated 2D estimates. Capture coverage does not establish checkpoint accuracy, coaching quality or shot outcome. Editable checkpoints are part of the workflow.

## Run and verify

Use `.nvmrc` (Node 22.18+):

```sh
npm ci
npm run dev
npm test
npm run typecheck
npx playwright install chromium
npm run test:e2e
npm run evaluate
```

Open [localhost:3000](http://localhost:3000). Production uses `npm run build && npm start`. The evaluation command builds a separate GPU configuration on loopback port 3112; `FAIRWAY_EVALUATION_DELEGATE=CPU npm run evaluate` uses port 3111. Run these sequentially. See [engineering notes](docs/ENGINEERING.md) for model/browser overrides and optional local integrations.

## Decisions and development

The [decision record](docs/DECISIONS.md) explains geometry correction, detector ownership and reviewable heuristic outputs. Maintained by JD Levine; implementation, tests and documentation were developed with Codex assistance.

Public demo footage is CC0; the independent evaluation recording is CC BY 4.0, credited separately in [the media record](public/examples/ATTRIBUTION.md). User footage is excluded. Application code is [MIT](LICENSE); third-party media/packages/models retain their own terms. The same-origin MediaPipe runtime and model include their [Apache 2.0 license and source notice](public/vision/v1/NOTICE.txt), and the build verifies their pinned hashes.

[Engineering notes](docs/ENGINEERING.md) · [Security guidance](SECURITY.md) · [Dated security review](docs/SECURITY-REVIEW.md)
