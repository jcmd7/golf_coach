import { test, expect, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const MODEL = "**/vision/v1/pose_landmarker_full.task";
const modelPath =
  process.env.FAIRWAY_MODEL_PATH ||
  "public/vision/v1/pose_landmarker_full.task";
let model: Buffer;
let video: { name: string; mimeType: string; buffer: Buffer };

test.beforeAll(async ({ browser }) => {
  model = await readFile(modelPath);
  expect(createHash("sha256").update(model).digest("hex")).toBe(
    "5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1",
  );
  const maker = await browser.newPage();
  const bytes = await maker.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext("2d")!;
    const stream = canvas.captureStream(20);
    const recorder = new MediaRecorder(stream, {
      mimeType: "video/webm;codecs=vp8",
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });
    recorder.start();
    for (let i = 0; i < 20; i++) {
      ctx.fillStyle = i % 2 ? "#224488" : "#448822";
      ctx.fillRect(0, 0, 320, 240);
      ctx.fillStyle = "white";
      ctx.fillRect(i * 10, 70, 30, 30);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    recorder.stop();
    await stopped;
    stream.getTracks().forEach((track) => track.stop());
    return Array.from(
      new Uint8Array(
        await new Blob(chunks, { type: "video/webm" }).arrayBuffer(),
      ),
    );
  });
  await maker.close();
  video = {
    name: "synthetic-pattern.webm",
    mimeType: "video/webm",
    buffer: Buffer.from(bytes),
  };
});

async function assets(page: Page) {
  let downloads = 0;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (
      new URL(request.url()).pathname === "/vision/v1/pose_landmarker_full.task"
    )
      downloads++;
  });
  // No uploaded clip or frame should leave the browser, including paid AI calls.
  await page.route("**/api/coach", () => {
    throw new Error("Unexpected AI request in local video acceptance test");
  });
  await page.addInitScript(() => {
    const active = new Set<string>();
    Object.assign(window, { fairwayVideoUrls: active });
    const create = URL.createObjectURL.bind(URL),
      revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (object) => {
      const url = create(object);
      if (object instanceof File) active.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      active.delete(url);
      revoke(url);
    };
  });
  await page.goto("/");
  return { downloads: () => downloads, errors };
}

async function upload(page: Page, input = "#replace-video") {
  await page.locator(input).setInputFiles(video);
  await expect(
    page.getByRole("button", { name: "Cancel analysis" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Cancel analysis" }),
  ).toBeHidden({ timeout: 120000 });
  await expect(page.locator(".error-banner")).toHaveCount(0);
  await expect(page.getByTestId("benchmark-status")).toBeVisible();
  await expect(page.locator('video[style*="-10000px"]')).toHaveCount(0);
}

test("decodes real video, runs the pose engine and exports honest missing-pose results", async ({
  page,
}) => {
  const state = await assets(page);
  await upload(page);
  await expect(page.getByTestId("benchmark-status")).toHaveText("NEEDS REVIEW");
  await page.locator(".benchmark-section > summary").click();
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export benchmark report (JSON)" })
    .click();
  const report = JSON.parse(
    await readFile((await (await download).path())!, "utf8"),
  );
  expect(report.source.sampleCount).toBeGreaterThanOrEqual(12);
  expect(report.metrics.tracking.value).toBe(0);
  expect(report.metrics.headSway.value).toBeNull();
  expect(state.errors).toEqual([]);
});

test("repeated uploads and comparison use independent detector state", async ({
  page,
}) => {
  const state = await assets(page);
  await upload(page);
  await upload(page);
  await page.getByRole("button", { name: "Compare swings" }).click();
  await upload(page, ".compare-grid input[type=file]");
  await expect(page.locator(".player-shell")).toHaveCount(2);
  await page
    .locator(".sync-buttons")
    .getByRole("button", { name: "Top", exact: true })
    .click();
  expect(state.downloads()).toBe(1);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { fairwayVideoUrls: Set<string> })
          .fairwayVideoUrls.size,
    ),
  ).toBe(2);
  expect(state.errors).toEqual([]);
});

test("cancellation during model download releases the decoder and permits retry", async ({
  page,
}) => {
  await assets(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(MODEL, async (route) => {
    await gate;
    await route.fulfill({
      body: model,
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  });
  await page.locator("#replace-video").setInputFiles(video);
  await expect(page.locator(".processing")).toContainText(
    "Loading pose-estimation model",
  );
  await page.getByRole("button", { name: "Cancel analysis" }).click();
  await expect(page.locator(".processing")).toHaveCount(0);
  await expect(page.locator('video[style*="-10000px"]')).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { fairwayVideoUrls: Set<string> })
          .fairwayVideoUrls.size,
    ),
  ).toBe(0);
  release();
  await upload(page);
});

test("failed model downloads can be retried", async ({ page }) => {
  await assets(page);
  await page.route(
    MODEL,
    (route) =>
      route.fulfill({
        status: 503,
        body: "unavailable",
        headers: { "Access-Control-Allow-Origin": "*" },
      }),
    { times: 1 },
  );
  await page.locator("#replace-video").setInputFiles(video);
  await expect(page.locator(".error-banner")).toContainText(
    "Could not download the pose model",
  );
  await expect(page.locator('video[style*="-10000px"]')).toHaveCount(0);
  await upload(page);
});

test("cancellation during detector initialization permits a clean retry", async ({
  page,
}) => {
  const state = await assets(page);
  let release!: () => void, started!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const initializing = new Promise<void>((resolve) => {
    started = resolve;
  });
  await page.route(
    /\/vision\/v1\/[^/]+\.js$/,
    async (route) => {
      started();
      await gate;
      await route.fallback();
    },
    { times: 1 },
  );
  await page.locator("#replace-video").setInputFiles(video);
  await initializing;
  await page.getByRole("button", { name: "Cancel analysis" }).click();
  await expect(page.locator(".processing")).toHaveCount(0);
  await expect(page.locator('video[style*="-10000px"]')).toHaveCount(0);
  release();
  await upload(page);
  expect(state.errors).toEqual([]);
});

test("invalid video reports an error and leaves upload usable", async ({
  page,
}) => {
  await assets(page);
  await page.locator("#replace-video").setInputFiles({
    name: "broken.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.from("not a video"),
  });
  await expect(page.locator(".error-banner")).toContainText(
    "could not be decoded",
  );
  await expect(page.locator(".processing")).toHaveCount(0);
  await expect(page.locator('video[style*="-10000px"]')).toHaveCount(0);
  await upload(page);
});

test("connection policy blocks vendor usage telemetry before a network request", async ({
  page,
}) => {
  let networkRequests = 0;
  await page.route("https://odml.pa.googleapis.com/**", (route) => {
    networkRequests++;
    return route.fulfill({ status: 204 });
  });
  const response = await page.goto("/");
  const policy = response!.headers()["content-security-policy"];
  expect(policy).toContain("connect-src 'self'");
  expect(policy).not.toContain("https://storage.googleapis.com");
  expect(policy).not.toContain("https://cdn.jsdelivr.net");
  expect(policy).not.toContain("odml.pa.googleapis.com");
  const blocked = await page.evaluate(async () => {
    try {
      await fetch("https://odml.pa.googleapis.com/v1/log", {
        method: "POST",
        body: "synthetic-policy-check",
      });
      return false;
    } catch {
      return true;
    }
  });
  expect(blocked).toBe(true);
  expect(networkRequests).toBe(0);
});

test("human footage produces visible overlays and playable controls", async ({
  page,
}, testInfo) => {
  await assets(page);
  if (process.env.FAIRWAY_POSE_VIDEO)
    await page
      .locator("#replace-video")
      .setInputFiles(process.env.FAIRWAY_POSE_VIDEO);
  else
    await page
      .getByRole("button", { name: "Try example swing", exact: true })
      .click();
  await expect(
    page.getByRole("button", { name: "Cancel analysis" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Cancel analysis" }),
  ).toBeHidden({ timeout: 120000 });
  await expect(page.locator(".error-banner")).toHaveCount(0);
  await page.locator(".benchmark-section > summary").click();
  await expect(page.getByTestId("check-landmarks")).toBeVisible();
  const alphaPixels = () =>
    page
      .locator(".player-stage canvas")
      .evaluate((canvas: HTMLCanvasElement) => {
        const data = canvas
          .getContext("2d")!
          .getImageData(0, 0, canvas.width, canvas.height).data;
        let count = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i]) count++;
        return count;
      });
  await expect.poll(alphaPixels).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Play video", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Pause video", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Pause video", exact: true }).click();
  const scrubber = page.getByRole("slider", { name: "Scrub swing video" });
  await scrubber.focus();
  await scrubber.press("Home");
  await scrubber.press("ArrowRight");
  await page.getByRole("button", { name: "Mark top here" }).click();
  await expect(
    page.locator(".phase-button").filter({ hasText: "Top" }),
  ).toContainText("0.01s");
  for (const control of await page.locator(".toggle-row").all())
    await control.click();
  await expect.poll(alphaPixels).toBe(0);
  for (const control of await page.locator(".toggle-row").all())
    await control.click();
  await expect.poll(alphaPixels).toBeGreaterThan(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("human-pose.png"),
    fullPage: true,
  });
});

test("public examples run real inference and support side-by-side comparison", async ({
  page,
}, testInfo) => {
  const state = await assets(page);
  await page
    .getByRole("button", { name: "Try example swing", exact: true })
    .click();
  await expect(page.locator(".processing")).toBeVisible();
  await expect(page.locator(".processing")).toHaveCount(0, { timeout: 120000 });
  await expect(page.locator(".error-banner")).toHaveCount(0);
  await expect(page.getByTestId("benchmark-status")).toBeVisible();
  await page.locator(".benchmark-section > summary").click();
  const downloading = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export benchmark report (JSON)" })
    .click();
  const report = JSON.parse(
    await readFile((await (await downloading).path())!, "utf8"),
  );
  expect(report.metrics.tracking.value).toBeGreaterThanOrEqual(70);
  expect(report.source.sampleCount).toBeGreaterThanOrEqual(12);
  expect(report.metrics.headSway.value).not.toBeNull();
  expect(report.result.passed).toBe(true);
  expect(report.phases.top).toBeGreaterThanOrEqual(4.3);
  expect(report.phases.top).toBeLessThanOrEqual(5.3);
  expect(report.phases.impact).toBeGreaterThanOrEqual(5.9);
  expect(report.phases.impact).toBeLessThanOrEqual(6.4);
  expect(report.engine.delegate).toBe(
    process.env.FAIRWAY_TEST_DELEGATE || "GPU",
  );
  await testInfo.attach("example-benchmark.json", {
    body: JSON.stringify(report, null, 2),
    contentType: "application/json",
  });
  await page.locator(".phase-button").nth(1).click();
  await page.waitForFunction((top) => {
    const video = document.querySelector<HTMLVideoElement>(
      ".player-stage video",
    );
    return (
      video &&
      !video.seeking &&
      video.readyState >= 2 &&
      Math.abs(video.currentTime - top) < 0.05
    );
  }, report.phases.top);
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  await page.screenshot({
    path: testInfo.outputPath("example-analysis.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Compare swings" }).click();
  await page.getByRole("button", { name: "Try reference example" }).click();
  await expect(page.locator(".processing")).toBeVisible();
  await expect(page.locator(".processing")).toHaveCount(0, { timeout: 120000 });
  await expect(page.locator(".player-shell")).toHaveCount(2);
  await page
    .locator(".sync-buttons")
    .getByRole("button", { name: "Top", exact: true })
    .click();
  await expect
    .poll(() =>
      page
        .locator(".player-shell video")
        .nth(1)
        .evaluate((video) => (video as HTMLVideoElement).currentTime),
    )
    .toBeGreaterThanOrEqual(4.4);
  expect(
    await page
      .locator(".player-shell video")
      .nth(1)
      .evaluate((video) => (video as HTMLVideoElement).currentTime),
  ).toBeLessThanOrEqual(5.4);
  await page
    .locator(".sync-buttons")
    .getByRole("button", { name: "Impact*", exact: true })
    .click();
  await expect
    .poll(() =>
      page
        .locator(".player-shell video")
        .nth(1)
        .evaluate((video) => (video as HTMLVideoElement).currentTime),
    )
    .toBeGreaterThanOrEqual(5.9);
  expect(
    await page
      .locator(".player-shell video")
      .nth(1)
      .evaluate((video) => (video as HTMLVideoElement).currentTime),
  ).toBeLessThanOrEqual(6.4);
  await expect(page.locator(".error-banner")).toHaveCount(0);
  for (const reading of await page.locator(".comparison-table strong").all())
    await expect(reading).not.toHaveText("—");
  expect(state.errors).toEqual([]);
  expect(state.downloads()).toBe(1);
  await page.screenshot({
    path: testInfo.outputPath("example-comparison.png"),
    fullPage: true,
  });
});

test("public builds disable remote coaching before the API handler", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Explain with AI" }),
  ).toHaveCount(0);
  for (const path of ["/api/coach", "/api/coach/", "/api/%63oach"]) {
    const response = await request.post(path, { data: { metrics: {} } });
    expect(response.status()).toBe(503);
    expect((await response.json()).code).toBe("REMOTE_COACHING_DISABLED");
  }
});

test("runtime download failures name the runtime and permit a retry", async ({
  page,
}) => {
  await assets(page);
  const runtime = /\/vision\/v1\/[^/]+\.js$/;
  await page.route(runtime, (route) =>
    route.fulfill({ status: 503, body: "unavailable" }),
  );
  await page.locator("#replace-video").setInputFiles(video);
  await expect(page.locator(".error-banner")).toContainText(
    "pose runtime could not load or start",
  );
  await page.unroute(runtime);
  await upload(page);
});
