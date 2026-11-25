# Fairway AI — Golf Swing Lab (MVP)

A browser-based golf swing analysis application. Upload a face-on golf swing and get **real** body-pose tracking, visual overlays, motion measurements, estimated swing checkpoints, comparison, and a transparent rule-based coaching layer. Optional OpenAI-powered explanations can be added without sending raw videos to the API.

![Status](https://img.shields.io/badge/status-MVP-orange)

## Run it

Requires **Node.js 22.18+** (`nvm use` selects the CI runtime) and a browser with modern WebAssembly support. The first analysis needs internet access to download MediaPipe WASM and the pose model. No account, database, or API key is needed for the core analyzer.

```bash
npm ci
npm run dev
# In another terminal: npm test
```

Open **http://localhost:3000** and upload an MP4/MOV/WebM golf swing (ideally 5–10 seconds). The first **18 seconds** are processed. In development the first model download and compile can take some time.

### Optional: AI interpretation

```bash
cp .env.example .env.local
# Edit .env.local and set OPENAI_API_KEY=your_key
npm run dev
# In another terminal: npm test
```

The button **Explain with AI** calls `/api/coach` with **numeric, 2D pose-derived metrics only**, not video. The key stays server-side. Without a key, local measurements and drill suggestions still work. API calls may incur usage charges. If deploying publicly, add rate limits, authentication, abuse protection, and spending limits **before enabling** the AI endpoint.

## Features implemented

- Upload and process a local golf swing video using **MediaPipe Pose Landmarker** (33 landmarks)
- Draw visible skeleton joints, original-address alignment axis, head trajectory
- Scrub and play in slow motion at 0.25×, 0.5×, 1×
- Estimate **address, top, impact, finish** (heuristic; top and impact can be manually corrected)
- Calculate camera-relative head movement, hip movement, projected torso angle, shoulder line, knee flex, and pose-coverage fraction
- Get rule-based observations and practice drills; optionally request an LLM explanation
- Compare two analyzed swing clips side by side and jump to corresponding checkpoints
- Runs in the browser without video upload, cloud storage, or server-side frame processing

## Benchmark 1 — capture-quality acceptance gate

After loading a **real face-on golf swing** video, the app shows a *Benchmark 01* panel with five checks:

1. Video decoded with nonzero resolution and duration.
2. At least 12 monotonic frame samples.
3. Shoulders, hips, knees, and ankles detected on **≥70%** of samples.
4. Address, top, impact **candidate**, and finish markers are in timeline order (manual corrections supported).
5. Head, hip, and torso 2D metrics are numerically available.

Use **Export benchmark report (JSON)** to save a reproducible capture-quality report (summary data only; no video or frames). Passing means *usable 2D capture*, **not** validated coaching, club detection, shot outcome, or calibrated 3D angles. For a genuine end-to-end acceptance, upload a 5–10 second permission-cleared golf clip in desktop and mobile browsers, inspect overlay positions through playback, manually check checkpoints, and export the report. Compare a second clip separately. Synthetic unit tests alone **cannot** certify the real-video benchmark.

CI runs `npm test`, `npm run typecheck`, and `npm run build` after installing dependencies. Client-side analysis requires network on first use to download MediaPipe WASM and pose model assets.

### Browser video regression checks

```bash
npx playwright install chromium
npm run test:e2e
```

The browser suite builds the application and tests desktop and mobile-sized Chromium viewports. It generates a small synthetic WebM in the browser, runs the real MediaPipe engine, checks repeated uploads/comparison, cancellation, recovery from a failed model download, corrupt video handling, and exported missing-pose results. It uses the installed package's WASM and a checksum-verified model downloaded into the ignored `.cache/` directory. Tests select the real CPU delegate for reproducibility on machines without hardware graphics acceleration; `FAIRWAY_TEST_DELEGATE=GPU` exercises the default GPU/fallback configuration. The suite does not call the optional AI API or upload video to a server.

Synthetic video tests verify runtime behavior, **not golf tracking accuracy**. An additional overlay/playback/checkpoint check runs only when you supply permitted local human footage:

```bash
FAIRWAY_POSE_VIDEO=/absolute/path/to/your-clip.mp4 npm run test:e2e
```

No external footage is bundled. Real face-on swing validation and physical phone/browser acceptance still require their own review. Mobile viewport emulation is not a physical-device test. On managed machines, `PLAYWRIGHT_CHROMIUM_EXECUTABLE` can select an installed Chromium, and `FAIRWAY_MODEL_PATH` can select a locally cached model with the required checksum. Preserve your network proxy and trusted CA configuration when downloading the model; certificate checks are not disabled.

Each analysis owns and closes its detector so timestamps/tracking state cannot carry into a second clip. Immutable model assets are cached in browser memory. Cancellation stops waiting and releases the decoder; if model initialization is already running, its late detector is closed when initialization finishes.

## Important limitations (do not remove in a commercial build)

- **2D video is not calibrated 3D biomechanics.** Values depend on camera angle, lens, occlusion, posture, and pixel geometry; movement is expressed relative to **address shoulder width** (not inches).
- **The app cannot reliably infer clubhead speed, clubface angle, shot outcome, impact contact, pressure shift, ground-reaction force, or 3D joint angles.**
- **Swing checkpoint guesses are approximate.** When a substantial wrist lift and return are observed, top is estimated before that first return so a higher follow-through is excluded. Partial/ambiguous clips use a looser timeline heuristic. Impact is a return-toward-address wrist-height candidate, **not verified contact**. Both can be corrected in the UI; the thresholds need evaluation on more golfers and camera setups.
- **Some degree measurements are projected image-plane angles**, not joint anatomy. This is not medical or injury advice.
- Angle calculations and shoulder-width normalization account for the source video's aspect ratio. This corrects pixel geometry; it does not calibrate the camera or recover 3D motion.
- **Coaching is heuristic**, not a validated golf instruction model. Personalized guidance should be evaluated with golf instructors and representative videos.
- Pose frames are sampled at roughly 9 FPS up to 120 total; this **can miss actual impact**, especially in fast swings. A future club-specific tracker and high-FPS decoding pipeline would address this.
- Currently analyzes one person, browser-side, and only the first 18 seconds of a video. Processing large videos can block the main thread because MediaPipe Web's `detectForVideo` is synchronous; move to a worker/decoding pipeline for production.
- Browser support varies by MOV codec. MP4/H.264 is the most predictable format.
- MediaPipe processes video pixels on-device. This app's connection policy permits the model/WASM downloads and its own API, and blocks the SDK's Google usage-telemetry endpoint. The SDK's default behavior is described in its [privacy notice](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/web/vision/README.md). External asset downloads still make normal network requests; optional AI sends numeric metrics only when requested.

## Architecture

```text
app/page.tsx -> components/SwingLab.tsx (state, upload, insights, comparison)
             -> components/VideoPlayer.tsx (scrub/player/canvas)
             -> lib/vision.ts (MediaPipe model and offline video sampling)
             -> lib/kinematics.ts (measurements, checkpoints, coaching rules)
             -> lib/overlay.ts (canvas tracking visuals)
app/api/coach/route.ts (optional OpenAI Responses API interpretation)
```

No data persistence yet. Each browser refresh clears the loaded videos and results.

## Suggested next milestones

1. Upload 15–30 real swings, validate tracking accuracy, common camera placements, and checkpoint detection; include manual address marking.
2. Move video inference to a worker/offscreen pipeline and add robust trim/crop controls.
3. Add shaft/clubhead detection via a specialist model. Ground-truth key impact events with 120–240fps footage.
4. Build a consistent swing normalization/calibration protocol (camera height, orientation, distance) and benchmark across golfers.
5. Save swing histories, coach notes, and goals in a database with explicit privacy/retention controls.
6. Add expert-reviewed drill library and evaluate whether coaching improves performance.

## Deployment

Push this folder to the GitHub repository you create and import the repository into Vercel (Next.js preset). Core pose processing runs client-side. Optional AI requires adding `OPENAI_API_KEY` as a server environment variable.

## Source links

- [MediaPipe Pose Landmarker for Web](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker/web_js)
- [MediaPipe JS API](https://developers.google.com/edge/api/mediapipe/js/tasks-vision.poselandmarker)
- [OpenAI Responses API](https://developers.openai.com/api/docs/guides/text)

## License

MIT (application code). Third-party packages/models retain their respective licenses and usage conditions.
