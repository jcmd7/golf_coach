import test from "node:test";
import assert from "node:assert/strict";
import { estimatePhases, measureSwing, coachingInsights, nearestFrame } from "../lib/kinematics.ts";

const square = { width: 1000, height: 1000 };

function makeFrames(count = 45) {
  return Array.from({ length: count }, (_, i) => {
    const p = Array.from({ length: 33 }, () => ({ x: .5, y: .5, visibility: 1 }));
    p[0] = { x: .5 + Math.sin(i / 15) * .015, y: .18, visibility: 1 };
    p[11] = { x: .4, y: .32, visibility: 1 }; p[12] = { x: .6, y: .32, visibility: 1 };
    p[15] = { x: .4, y: .6 - Math.sin(i / (count - 1) * Math.PI) * .32, visibility: 1 };
    p[16] = { x: .6, y: .6 - Math.sin(i / (count - 1) * Math.PI) * .32, visibility: 1 };
    p[23] = { x: .44, y: .57, visibility: 1 }; p[24] = { x: .56, y: .57, visibility: 1 };
    p[25] = { x: .45, y: .78, visibility: 1 }; p[26] = { x: .55, y: .78, visibility: 1 };
    p[27] = { x: .45, y: .94, visibility: 1 }; p[28] = { x: .55, y: .94, visibility: 1 };
    return { time: i * .1, landmarks: p };
  });
}

test("estimated swing phases progress through a synthetic backswing/downswing", () => {
  const frames = makeFrames(); const phases = estimatePhases(frames);
  assert.ok(phases.top > phases.address);
  assert.ok(phases.impact > phases.top);
  assert.ok(phases.finish >= phases.impact);
});

function wristTrajectory(heights) {
  const frames = makeFrames(heights.length);
  for (let i = 0; i < frames.length; i++) {
    frames[i].landmarks[15].y = heights[i];
    frames[i].landmarks[16].y = heights[i];
  }
  return frames;
}

test("backswing top precedes the first return even when follow-through hands are higher", () => {
  const phases = estimatePhases(wristTrajectory([.6, .59, .5, .3, .2, .4, .6, .45, .05, .2, .3, .4]));
  near(phases.top, .4, "backswing top");
  near(phases.impact, .6, "first return candidate");
  assert.ok(phases.finish > phases.impact);
});

test("small address waggles do not become the swing's first lift/return cycle", () => {
  const phases = estimatePhases(wristTrajectory([.6, .59, .6, .58, .6, .5, .3, .25, .4, .59, .55, .1, .3]));
  near(phases.top, .7, "backswing top after waggles");
  near(phases.impact, .9, "first return candidate");
});

test("camera-relative head movement and tracking coverage are finite", () => {
  const frames = makeFrames(); const metrics = measureSwing(frames, estimatePhases(frames), square);
  assert.equal(metrics.tracking.value, 100);
  assert.ok(metrics.headSway.value > 0);
  assert.ok(metrics.headSway.value < 100);
  assert.equal(metrics.shoulderTilt.value, 0);
  assert.ok(coachingInsights(metrics).length > 0);
});

test("missing poses do not produce invented measurements", () => {
  const frames = [{time:0,landmarks:null},{time:.1,landmarks:null}];
  const metrics = measureSwing(frames, estimatePhases(frames), square);
  assert.equal(metrics.tracking.value, 0);
  assert.equal(metrics.headSway.value, null);
  assert.equal(metrics.hipSway.value, null);
  assert.match(coachingInsights(metrics)[0].title, /camera/i);
});

test("nearest-frame lookup is stable at boundaries", () => {
  const frames = makeFrames(5);
  assert.equal(nearestFrame(frames, -3)?.time, 0);
  assert.equal(nearestFrame(frames, 99)?.time, .4);
});

// Coordinates below describe known pixel geometry on a 1000 × 1000 image.
// Padding the image changes normalized coordinates, but not the physical pose.
function geometricCapture() {
  const frames = [0, 1, 2, 3].map(time => {
    const landmarks = Array.from({ length: 33 }, () => ({ x: .5, y: .5, visibility: 1 }));
    const moving = time === 1;
    for (const [i, x, y] of [
      [0, 500 + (moving ? 40 : 0), 150],
      [11, 350 + (moving ? 120 : 0), 300], [12, 650 + (moving ? 120 : 0), 400],
      [23, 450 + (moving ? 20 : 0), 600], [24, 550 + (moving ? 20 : 0), 600],
      [25, 400, 800], [26, 600, 800], [27, 500, 1000], [28, 500, 1000],
    ]) landmarks[i] = { x: x / 1000, y: y / 1000, visibility: 1 };
    return { time, landmarks };
  });
  return { frames, phases: { address: 0, top: 1, impact: 2, finish: 3 }, ...square };
}

function paddedCapture(capture, width, height, left, top) {
  return {
    ...capture, width, height,
    frames: capture.frames.map(frame => ({
      ...frame,
      landmarks: frame.landmarks.map(point => ({
        ...point,
        x: (point.x * capture.width + left) / width,
        y: (point.y * capture.height + top) / height,
      })),
    })),
  };
}

function near(actual, expected, label) {
  assert.ok(actual !== null && Math.abs(actual - expected) < 1e-9, `${label}: ${actual} vs ${expected}`);
}

test("projected angles and sway match known pixel geometry", () => {
  const clip = geometricCapture();
  const metrics = measureSwing(clip.frames, clip.phases, clip);
  near(metrics.spineChange.value, Math.atan(100 / 250) * 180 / Math.PI, "torso angle");
  near(metrics.shoulderTilt.value, Math.atan(100 / 300) * 180 / Math.PI, "shoulder angle");
  near(metrics.kneeFlex.value, Math.atan(50 / 200) * 180 / Math.PI + Math.atan(100 / 200) * 180 / Math.PI, "knee flex");
  near(metrics.headSway.value, 40 / Math.hypot(300, 100) * 100, "head movement");
  near(metrics.hipSway.value, 20 / Math.hypot(300, 100) * 100, "hip movement");
});

for (const [label, width, height, left, top] of [
  ["portrait", 1000, 2000, 0, 200],
  ["landscape", 2000, 1000, 300, 0],
]) test(`measurements survive ${label} padding without changing the pose`, () => {
  const original = geometricCapture();
  const padded = paddedCapture(original, width, height, left, top);
  const expected = measureSwing(original.frames, original.phases, original);
  const actual = measureSwing(padded.frames, padded.phases, padded);
  for (const key of Object.keys(expected)) near(actual[key].value, expected[key].value, key);
});

test("uniform video resizing does not change measurements", () => {
  const clip = paddedCapture(geometricCapture(), 1000, 2000, 0, 200);
  const expected = measureSwing(clip.frames, clip.phases, clip);
  const actual = measureSwing(clip.frames, clip.phases, { width: 2400, height: 4800 });
  assert.deepEqual(actual, expected);
});

test("invalid video dimensions suppress geometry but retain pose coverage", () => {
  const clip = geometricCapture();
  for (const dimensions of [
    { width: 0, height: 1000 }, { width: 1000, height: -1 },
    { width: NaN, height: 1000 }, { width: 1000, height: Infinity },
  ]) {
    const metrics = measureSwing(clip.frames, clip.phases, dimensions);
    for (const key of ["headSway", "hipSway", "spineChange", "shoulderTilt", "kneeFlex"]) assert.equal(metrics[key].value, null, key);
    assert.equal(metrics.tracking.value, 100);
  }
});


// Benchmark 1 tests capture usability, not actual golf coaching accuracy.
import { evaluateBenchmark, benchmarkReport, hasCorePose } from "../lib/benchmark.ts";

test("benchmark quality gate passes an ordered, well tracked synthetic capture", () => {
  const frames = makeFrames();
  const clip = { id: "fixture", name: "synthetic.mp4", url: "blob:test", duration: 4.4, analyzedDuration: 4.4, width: 1080, height: 1920, frames, phases: estimatePhases(frames) };
  const result = evaluateBenchmark(clip);
  assert.equal(result.passed, true, JSON.stringify(result.checks));
  assert.equal(benchmarkReport(clip).result.passed, true);
});

test("benchmark gate rejects missing key joints even if pose arrays exist", () => {
  const frames = makeFrames();
  for (const frame of frames) frame.landmarks[27].visibility = 0.1;
  const result = evaluateBenchmark({ frames, phases: estimatePhases(frames), width: 1080, height: 1920, analyzedDuration: 4.4 });
  assert.equal(hasCorePose(frames[0].landmarks), false);
  assert.equal(result.passed, false);
  assert.ok(result.checks.some(check => check.id === "landmarks" && !check.passed));
  assert.ok(result.checks.some(check => check.id === "metrics" && !check.passed));
});

test("benchmark gate detects out-of-order checkpoint edits", () => {
  const frames = makeFrames();
  const phases = estimatePhases(frames);
  const result = evaluateBenchmark({ frames, phases: { ...phases, impact: phases.top - .1 }, width: 1080, height: 1920, analyzedDuration: 4.4 });
  assert.equal(result.passed, false);
  assert.ok(result.checks.some(check => check.id === "phases" && !check.passed));
});

test("benchmark export uses video dimensions for its measurements", () => {
  const original = geometricCapture();
  const clip = { ...paddedCapture(original, 1000, 2000, 0, 200), id: "geometry", name: "synthetic.mp4", url: "blob:test", duration: 3, analyzedDuration: 3 };
  const report = benchmarkReport(clip);
  const expected = measureSwing(original.frames, original.phases, original);
  for (const key of Object.keys(expected)) near(report.metrics[key].value, expected[key].value, key);
});
