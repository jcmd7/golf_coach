import { chromium } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { cpus, platform, arch, totalmem } from "node:os";
const base = process.env.FAIRWAY_EVALUATION_URL || "http://127.0.0.1:3112";
if (new URL(base).hostname !== "127.0.0.1")
  throw new Error("Use a loopback evaluation server.");
const delegate = process.env.FAIRWAY_EVALUATION_DELEGATE || "GPU";
const repeats = Number(process.env.FAIRWAY_EVALUATION_REPEATS || 2);
if (!Number.isInteger(repeats) || repeats < 2 || repeats > 5)
  throw new Error("Use 2–5 repetitions.");
const manifest = JSON.parse(
  await readFile("docs/evaluation/cases.json", "utf8"),
);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const model = await readFile("public/vision/v1/pose_landmarker_full.task");
const files = ["lib/vision.ts", "lib/kinematics.ts", "lib/benchmark.ts"];
const codeHashes = Object.fromEntries(
  await Promise.all(
    files.map(async (file) => [file, sha(await readFile(file))]),
  ),
);
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const results = [],
  failures = [];
const distance = (value, interval) =>
  interval
    ? Math.round(Math.max(interval[0] - value, 0, value - interval[1]) * 1000) /
      1000
    : null;
try {
  for (const item of manifest.cases) {
    if (sha(await readFile(item.file)) !== item.sha256)
      throw new Error("Input checksum mismatch: " + item.id);
    const context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
      }),
      page = await context.newPage(),
      errors = [],
      payloads = [];
    const requests = {};
    let assetBytes = 0;
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("response", (response) => {
      const path = new URL(response.url()).pathname;
      if (path.startsWith("/vision/v1/")) {
        requests[path] = (requests[path] || 0) + 1;
        payloads.push(
          response.body().then((body) => {
            assetBytes += body.length;
          }),
        );
      }
    });
    await page.route("**/api/**", () => {
      throw new Error("Unexpected API call.");
    });
    await page.goto(base);
    const renderer = await page.evaluate(() => {
      const canvas = document.createElement("canvas"),
        gl = canvas.getContext("webgl2");
      if (!gl) return "WebGL2 unavailable";
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const value = ext
        ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
        : gl.getParameter(gl.RENDERER);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return String(value);
    });
    const runs = [];
    for (let i = 0; i < repeats; i++) {
      console.log(delegate, item.id, "starting run", i + 1);
      const start = performance.now();
      await page.locator("#replace-video").setInputFiles(item.file);
      await page
        .locator(".processing")
        .waitFor({ state: "visible", timeout: 10000 });
      await page
        .locator(".processing")
        .waitFor({ state: "hidden", timeout: 240000 });
      const elapsedMs = Math.round(performance.now() - start);
      if (await page.locator(".error-banner").count())
        throw new Error(await page.locator(".error-banner").innerText());
      if (
        !(await page
          .locator(".benchmark-section")
          .evaluate((element) => element.open))
      )
        await page.locator(".benchmark-section > summary").click();
      const download = page.waitForEvent("download");
      await page
        .getByRole("button", { name: "Export benchmark report (JSON)" })
        .click();
      const report = JSON.parse(
        await readFile(await (await download).path(), "utf8"),
      );
      const topDistance = distance(
          report.phases.top,
          item.topReferenceInterval,
        ),
        impactDistance = distance(
          report.phases.impact,
          item.impactReferenceInterval,
        );
      if (
        report.result.passed !== item.expectedCapture ||
        topDistance > 0 ||
        impactDistance > 0 ||
        report.engine.delegate !== delegate
      )
        failures.push(item.id + " run " + i);
      console.log(delegate, item.id, "completed run", i + 1, elapsedMs, report.phases);
      runs.push({
        mode: i ? "warm-page" : "cold-page-local-assets",
        elapsedMs,
        delegate: report.engine.delegate,
        capturePass: report.result.passed,
        trackingCoveragePercent: report.metrics.tracking.value,
        sampleCount: report.source.sampleCount,
        topSeconds: report.phases.top,
        impactSeconds: report.phases.impact,
        referenceDistanceSeconds: topDistance,
        impactReferenceDistanceSeconds: impactDistance,
        resolution: report.source.resolution,
      });
    }
    await Promise.all(payloads);
    if (errors.length) throw new Error(JSON.stringify(errors));
    results.push({
      ...item,
      renderer,
      assetBytesRequested: assetBytes,
      assetResponses: requests,
      runs,
    });
    console.log(delegate, item.id, JSON.stringify(runs));
    await context.close();
  }
  const report = {
    generatedAt: new Date().toISOString(),
    commit: process.env.FAIRWAY_EVALUATION_COMMIT || "working-tree",
    codeHashes,
    modelSha256: sha(model),
    mode: delegate,
    browser: await browser.version(),
    runtime: {
      node: process.version,
      platform: platform(),
      arch: arch(),
      logicalCpus: cpus().length,
      memoryGiB: Math.round(totalmem() / 1024 ** 3),
    },
    repeats,
    conditions:
      "Actual same-origin model/WASM assets; no inference outputs substituted. Cold/warm page timings include decode, initialization and inference but exclude internet delivery. GPU is software WebGL in this environment, not physical laptop/phone validation. Asset payload counts are response-body bytes and are not network-transfer measurements.",
    annotationNotice: manifest.annotationNotice,
    failures,
    results,
  };
  await writeFile(
    process.env.FAIRWAY_EVALUATION_OUTPUT ||
      "docs/evaluation/" +
        (delegate === "CPU" ? "results-cpu.json" : "results.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  if (failures.length)
    throw new Error("Regression checks failed: " + failures.join(", "));
} finally {
  await browser.close();
}
