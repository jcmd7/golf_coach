import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import type { PoseFrame, SwingAnalysis } from "./kinematics";
import { estimatePhases } from "./kinematics";

const WASM = "/vision/v1";
const MODEL = "/vision/v1/pose_landmarker_full.task";
let assetsPromise: Promise<{
  vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
  model: Uint8Array;
}> | null = null;

function getAssets() {
  if (!assetsPromise) {
    assetsPromise = (async () => {
      const [vision, response] = await Promise.all([
        FilesetResolver.forVisionTasks(WASM),
        fetch(MODEL).catch(() => {
          throw new Error(
            "Could not download the pose model. Check your connection and retry.",
          );
        }),
      ]);
      if (!response.ok)
        throw new Error(
          "Could not download the pose model. Check your connection and retry.",
        );
      return { vision, model: new Uint8Array(await response.arrayBuffer()) };
    })().catch((error) => {
      assetsPromise = null;
      throw error;
    });
  }
  return assetsPromise;
}

async function createLandmarker({
  vision,
  model,
}: Awaited<ReturnType<typeof getAssets>>) {
  const options = {
    runningMode: "VIDEO" as const,
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5,
  };
  const create = async (delegate: "CPU" | "GPU") => ({
    instance: await PoseLandmarker.createFromOptions(vision, {
      ...options,
      baseOptions: { modelAssetBuffer: model, delegate },
    }),
    delegate,
  });
  try {
    if (process.env.NEXT_PUBLIC_POSE_DELEGATE === "CPU")
      return await create("CPU");
    try {
      return await create("GPU");
    } catch {
      return await create("CPU");
    }
  } catch {
    throw new Error(
      "The pose runtime could not load or start. Reload the page and retry, or try another browser.",
    );
  }
}

const canceled = () => new DOMException("Analysis canceled", "AbortError");

// Model initialization cannot be interrupted by the SDK. Release a late result
// after cancellation, while letting the UI stop waiting immediately.
function withAbort<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
  dispose?: (value: T) => void,
): Promise<T> {
  if (!signal) return promise;
  return new Promise((resolve, reject) => {
    const abort = () => reject(canceled());
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        try {
          if (signal.aborted) dispose?.(value);
          else resolve(value);
        } catch (error) {
          reject(error);
        }
      },
      (error) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      },
    );
  });
}

function waitEvent(
  element: HTMLVideoElement,
  event: string,
  timeoutMs = 15000,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer);
      element.removeEventListener(event, ok);
      element.removeEventListener("error", fail);
      signal?.removeEventListener("abort", abort);
    };
    const ok = () => {
      cleanup();
      resolve();
    };
    const fail = () => {
      cleanup();
      reject(new Error("The video could not be decoded in this browser."));
    };
    const abort = () => {
      cleanup();
      reject(canceled());
    };
    const timer = window.setTimeout(() => {
      cleanup();
      reject(
        new Error(`Timed out waiting for the video (${event}). Try MP4/H.264.`),
      );
    }, timeoutMs);
    element.addEventListener(event, ok, { once: true });
    element.addEventListener("error", fail, { once: true });
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
  });
}

async function seekTo(
  video: HTMLVideoElement,
  time: number,
  signal?: AbortSignal,
) {
  if (signal?.aborted)
    throw new DOMException("Analysis canceled", "AbortError");
  if (Math.abs(video.currentTime - time) < 0.002 && video.readyState >= 2)
    return;
  const seeked = waitEvent(video, "seeked", 12000, signal);
  video.currentTime = time;
  await seeked;
  if (signal?.aborted)
    throw new DOMException("Analysis canceled", "AbortError");
}

export async function analyzeVideo(
  file: File,
  onProgress: (progress: number, status: string) => void,
  signal?: AbortSignal,
): Promise<SwingAnalysis> {
  if (signal?.aborted) throw canceled();
  if (
    !file.type.startsWith("video/") &&
    !/\.(mp4|mov|m4v|webm)$/i.test(file.name)
  )
    throw new Error("Please choose a video file.");
  if (file.size > 200 * 1024 * 1024)
    throw new Error("For this browser MVP, please use a video under 200 MB.");
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.style.cssText =
    "position:fixed;left:-10000px;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
  document.body.appendChild(video);
  let landmarker: PoseLandmarker | null = null;
  let delegate: "CPU" | "GPU" = "CPU";
  try {
    onProgress(0, "Loading video metadata");
    video.src = url;
    video.load();
    if (video.readyState < 1)
      await waitEvent(video, "loadedmetadata", 15000, signal);
    if (video.readyState < 2)
      await waitEvent(video, "loadeddata", 15000, signal);
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0)
      throw new Error(
        "Could not determine clip duration. Try a short MP4 file.",
      );
    const analyzedDuration = Math.min(duration, 18);
    const sampleCount = Math.max(
      12,
      Math.min(120, Math.ceil(analyzedDuration * 9)),
    );
    onProgress(2, "Loading pose-estimation model (first run may take longer)");
    const assets = await withAbort(getAssets(), signal);
    // A detector owns temporal tracking state. Each clip gets its own instance;
    // only immutable assets are shared between uploads.
    const engine = await withAbort(createLandmarker(assets), signal, (value) =>
      value.instance.close(),
    );
    landmarker = engine.instance;
    delegate = engine.delegate;
    const frames: PoseFrame[] = [];
    const sampleEnd = Math.min(
      analyzedDuration,
      Math.max(duration - 0.04, duration / 2),
    );
    for (let i = 0; i < sampleCount; i++) {
      if (signal?.aborted)
        throw new DOMException("Analysis canceled", "AbortError");
      const t = (sampleEnd * i) / (sampleCount - 1);
      await seekTo(video, t, signal);
      // A monotonic clock is mandatory in VIDEO mode, independent of browser seek precision.
      const result = landmarker.detectForVideo(video, t * 1000);
      const points = result.landmarks[0];
      frames.push({
        time: t,
        landmarks: points
          ? points.map((p) => ({
              x: p.x,
              y: p.y,
              z: p.z,
              visibility: p.visibility,
            }))
          : null,
      });
      onProgress(
        2 + Math.round((96 * (i + 1)) / sampleCount),
        `Tracking pose · frame ${i + 1} of ${sampleCount}`,
      );
      if (i % 6 === 0)
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    }
    onProgress(100, "Analysis complete");
    return {
      id: `${file.name}-${Date.now()}`,
      name: file.name,
      url,
      duration,
      analyzedDuration,
      width: video.videoWidth,
      height: video.videoHeight,
      frames,
      phases: estimatePhases(frames),
      phaseOrigin: "estimated",
      delegate,
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    video.remove();
    landmarker?.close();
  }
}
