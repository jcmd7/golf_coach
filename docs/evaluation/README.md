# Reproducible checkpoint evaluation

This engineering regression records actual browser inference, checkpoint references, capture gates and timings on the CPU and production GPU paths. The examples informed the fix; they are development cases, not independent accuracy evidence.

## Reproduce

```sh
npm ci
npx playwright install chromium
npm run evaluate
FAIRWAY_EVALUATION_DELEGATE=CPU npm run evaluate
```

Run delegates sequentially. Each command verifies the same-origin model/runtime hashes, builds an isolated configuration, starts its own loopback server (GPU 3112, CPU 3111), and runs two analyses per case. It will not reuse or stop an unrelated server. `FAIRWAY_EVALUATION_REPEATS` accepts 2–5; `PLAYWRIGHT_CHROMIUM_EXECUTABLE` selects an installed Chromium.

Actual model/WASM assets are served by the app without substituting inference outputs. Timings include decoding, initialization and inference but exclude internet delivery. A fresh browser context is used per case; repeated analyses create fresh detectors and reuse immutable assets. GPU here means software WebGL in headless Chromium. The CPU run shared host load with other checks; neither timing set is a controlled device-speed comparison.

## Current results

| Delegate | Case             | First / repeat time | Top / estimated Impact | Capture      |
| -------- | ---------------- | ------------------- | ---------------------- | ------------ |
| GPU      | example-a        | 73.11 s / 74.10 s   | 4.80 / 6.14 s          | pass         |
| GPU      | example-b        | 70.70 s / 68.98 s   | 4.58 / 6.14 s          | pass         |
| GPU      | kanagawa-distant | 102.50 s / 96.36 s  | not valid swing events | needs review |
| GPU      | no-person        | 17.67 s / 16.64 s   | not valid swing events | needs review |
| CPU      | example-a        | 31.51 s / 57.54 s   | 4.58 / 6.14 s          | pass         |
| CPU      | example-b        | 49.62 s / 67.92 s   | 4.58 / 6.14 s          | pass         |
| CPU      | kanagawa-distant | 75.40 s / 67.92 s   | not valid swing events | needs review |
| CPU      | no-person        | 4.44 s / 3.04 s     | not valid swing events | needs review |

Exact source/model/input hashes, renderer, runtime, per-run timings and delegate are recorded in [GPU results](results.json) and [CPU results](results-cpu.json). CI checks these reports against the measured source and input hashes, runs the full CPU browser suite, and exercises both public examples on the default GPU path at desktop and mobile viewports.

The two face-on cases are different takes from one recording. Kanagawa is an independent distant/elevated recording; the black-frame clip is a synthetic no-person control. This is four cases, three real clips and two source recordings. Attribution is in [the media record](../../public/examples/ATTRIBUTION.md).

## The failure and correction

The [pre-fix report](results-before-fix.json) preserves the earlier CPU example-B top miss. Production GPU traces also placed the top in follow-through: one take narrowly missed an absolute return-to-address cutoff, while the other lost one wrist during backswing and discarded usable frames.

The revised estimator uses available visible wrists and relative recovery of the first substantial lift. It selects the first recovered low-hand peak before follow-through. A missing complete cycle or top-to-impact gap over three seconds requires review. Manual checkpoint controls remain available; manual edits are marked in exports. Plausible timing and core-joint coverage do not establish golf-mechanics accuracy or detect club/ball contact.

Top and impact intervals come from **unblinded Codex visual inspection**, are broad and not expert-reviewed. The examples informed heuristic development. Zero distance outside an interval means inside that interval, not zero estimation error. Distant/no-person fallback times are not valid swing events.

## Physical-device acceptance still to collect

On a real laptop and phone, use the public demo's default GPU path with both examples. Inspect Top and estimated Impact against the video, export the actual delegate/timestamps, and verify no external CDN is needed. Record device, browser, renderer, latency and any CPU fallback. Mobile viewport emulation and software WebGL do not complete this check. Broader subjects/cameras and blinded expert labels are separate evidence; see [the review protocol](REVIEW-PROTOCOL.md).

The synthetic control can be reproduced with:

```sh
ffmpeg -f lavfi -i color=c=black:s=320x240:r=20:d=2 -an -map_metadata -1 -c:v libx264 -pix_fmt yuv420p -movflags +faststart public/evaluation/no-person.mp4
```
