# Reproducible local evaluation

This small engineering study records actual browser inference, timing, capture gates and known checkpoint failures. It is not an expert validation of golf coaching, a generalization study or a device performance promise.

## Reproduce

```sh
npm ci
npx playwright install chromium
npm run evaluate
```

The command verifies the model checksum, builds with the CPU delegate, starts an isolated loopback Next.js server on port 3111, and runs three analyses per case. Stop any unrelated service using that port first; the runner does not reuse or stop another process. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` if using a system Chromium. `FAIRWAY_EVALUATION_REPEATS` accepts 2–5 repetitions.

Actual package WASM and checksum-verified model bytes are routed from a local cache. No model outputs are substituted. Timings include decoding, initialization and inference; they **exclude internet asset-download latency**. A fresh browser context is used per case. Subsequent runs reuse immutable asset bytes and create a fresh detector. Shared host load and headless CPU execution affect timings.

## Recorded run

Generated: `2026-11-29T19:13:52.541Z`. Browser: Chromium `156.0.8078.79`; Node `v24.22.3`; Linux `x64`. Hardware metadata and exact model/source hashes are in [results.json](results.json).

| Case | Cold page, local assets | Median warm page | Core-joint coverage | Capture gate | Distance outside top reference interval |
| --- | --- | --- | --- | --- | --- |
| example-a | 14.16 s | 13.43 s | 100.0% | pass | 0 s |
| example-b | 11.04 s | 10.96 s | 100.0% | pass | 2.196 s |
| kanagawa-distant | 23.58 s | 22.51 s | 36.7% | needs review | not labelled |
| no-person | 1.81 s | 1.76 s | 0.0% | needs review | not labelled |

The two face-on cases contain different takes from one recording. Kanagawa is an independent recording with distant/elevated framing. The black-frame case is a synthetic no-person control. This is four cases, three real clips, two source recordings—not four independent subjects. Attribution and media licenses are in [the media record](../../public/examples/ATTRIBUTION.md).

## What failed and why review matters

Example B's automatic top is later than the supplied visual interval even with 100% core-joint coverage. Core-joint coverage does not certify wrist-event timing or golf mechanics. The UI allows the visitor to scrub to the top and select **Mark top here**; exported reports then reflect that correction. No heuristic thresholds were changed to make this small set pass.

Distant framing and the no-person input both produce a failed capture gate. Their fallback checkpoint values should not be interpreted as valid swing events.

The top references were selected by **Codex visual inspection**, with broad intervals, and are **unblinded and not expert-reviewed**. Earlier demo predictions had been visible during development. A distance of zero means inside that broad interval; it is not zero estimation error. These comparisons support debugging, not an independent accuracy claim. The distant clip has no reliable top annotation. See [cases.json](cases.json).

## Provenance and maintenance

Each input has a SHA-256. The report binds the measured vision, geometry and benchmark source files and the model hash. `tests/evaluation.test.mjs` fails when those measured sources or inputs no longer match the committed report. Re-run evaluation after a relevant algorithm change. Recorded timings are descriptive and are not a CI speed threshold.

The synthetic negative control is produced with:

```sh
ffmpeg -f lavfi -i color=c=black:s=320x240:r=20:d=2 -an -map_metadata -1 -c:v libx264 -pix_fmt yuv420p -movflags +faststart public/evaluation/no-person.mp4
```

Independent human annotations, varied camera/subject recordings, physical-device measurements and user feedback remain future evidence. No athlete endorsement, customer adoption or coaching improvement is asserted. A [review protocol](REVIEW-PROTOCOL.md) is supplied for collecting those results honestly.
