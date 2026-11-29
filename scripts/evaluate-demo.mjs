import { chromium } from "@playwright/test";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { basename } from "node:path";
import { cpus, platform, arch, totalmem } from "node:os";
const base = process.env.FAIRWAY_EVALUATION_URL || "http://127.0.0.1:3111";
if (new URL(base).hostname !== "127.0.0.1")
  throw new Error("Use an explicit local evaluation server.");
const count = Number(process.env.FAIRWAY_EVALUATION_REPEATS || 3);
if (!Number.isInteger(count) || count < 2 || count > 5)
  throw new Error("Use 2–5 repeats.");
const manifest = JSON.parse(
  await readFile("docs/evaluation/cases.json", "utf8"),
);
const model = await readFile(
  process.env.FAIRWAY_MODEL_PATH ||
    ".cache/fairway-e2e/pose_landmarker_full.task",
);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
if (
  sha(model) !==
  "5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1"
)
  throw new Error("Model hash mismatch.");
const sources = ["lib/vision.ts", "lib/kinematics.ts", "lib/benchmark.ts"];
const codeHashes = Object.fromEntries(
  await Promise.all(
    sources.map(async (file) => [file, sha(await readFile(file))]),
  ),
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  headless: true,
});
const results = [];
try {
  for (const item of manifest.cases) {
    if (sha(await readFile(item.file)) !== item.sha256)
      throw new Error("Fixture checksum mismatch: " + item.id);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    const page = await context.newPage(),
      errors = [];
    let assetBytes = 0;
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.2/wasm/*",
      async (route) => {
        const name = basename(new URL(route.request().url()).pathname),
          body = await readFile(
            "node_modules/@mediapipe/tasks-vision/wasm/" + name,
          );
        assetBytes += body.length;
        await route.fulfill({
          body,
          contentType: name.endsWith(".wasm")
            ? "application/wasm"
            : "text/javascript",
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      },
    );
    await page.route(
      "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task",
      async (route) => {
        assetBytes += model.length;
        await route.fulfill({
          body: model,
          contentType: "application/octet-stream",
          headers: { "Access-Control-Allow-Origin": "*" },
        });
      },
    );
    await page.route("**/api/**", () => {
      throw new Error("Unexpected API request.");
    });
    await page.goto(base);
    const runs = [];
    for (let i = 0; i < count; i++) {
      const start = performance.now();
      await page.locator("#replace-video").setInputFiles(item.file);
      await page
        .locator(".processing")
        .waitFor({ state: "visible", timeout: 10000 });
      await page
        .locator(".processing")
        .waitFor({ state: "hidden", timeout: 180000 });
      const elapsedMs = Math.round(performance.now() - start);
      if (await page.locator(".error-banner").count())
        throw new Error(await page.locator(".error-banner").innerText());
      const download = page.waitForEvent("download");
      await page
        .getByRole("button", { name: "Export benchmark report (JSON)" })
        .click();
      const report = JSON.parse(
        await readFile(await (await download).path(), "utf8"),
      );
      const interval = item.topReferenceInterval,
        top = report.phases.top;
      const topDistance = interval
        ? Math.max(interval[0] - top, 0, top - interval[1])
        : null;
      runs.push({
        mode: i ? "warm-page" : "cold-page-local-assets",
        elapsedMs,
        capturePass: report.result.passed,
        trackingCoveragePercent: report.metrics.tracking.value,
        sampleCount: report.source.sampleCount,
        topSeconds: top,
        referenceDistanceSeconds:
          topDistance === null ? null : Math.round(topDistance * 1000) / 1000,
        resolution: report.source.resolution,
      });
    }
    if (errors.length) throw new Error(JSON.stringify(errors));
    results.push({
      id: item.id,
      file: item.file,
      sha256: item.sha256,
      sourceRecording: item.sourceRecording,
      expectedCapture: item.expectedCapture,
      topReferenceInterval: item.topReferenceInterval,
      assetBytesRequested: assetBytes,
      runs,
    });
    console.log(item.id, JSON.stringify(runs));
    await context.close();
  }
  const report = {
    generatedAt: new Date().toISOString(),
    commit: process.env.FAIRWAY_EVALUATION_COMMIT || "working-tree",
    codeHashes,
    modelSha256: sha(model),
    mode: "CPU (build with NEXT_PUBLIC_POSE_DELEGATE=CPU)",
    browser: await browser.version(),
    runtime: {
      node: process.version,
      platform: platform(),
      arch: arch(),
      logicalCpus: cpus().length,
      memoryGiB: Math.round(totalmem() / 1024 ** 3),
    },
    repeats: count,
    conditions:
      "Headless desktop Chromium in a shared Linux environment. Actual model/WASM bytes served from a local verified cache. Timings include decode, initialization and inference but exclude internet asset-download latency. Warm runs reuse only immutable assets; each clip receives a new detector.",
    annotationNotice: manifest.annotationNotice,
    results,
  };
  await mkdir("docs/evaluation", { recursive: true });
  await writeFile(
    "docs/evaluation/results.json",
    JSON.stringify(report, null, 2) + "\n",
  );
} finally {
  await browser.close();
}
