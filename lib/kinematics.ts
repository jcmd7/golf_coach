/** Measurements are 2D video estimates, never calibrated inches or 3D joint angles. */
export type Landmark = {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
};
export type PoseFrame = { time: number; landmarks: Landmark[] | null };
export type PhaseKey = "address" | "top" | "impact" | "finish";
export type PhaseTimes = Record<PhaseKey, number>;
export type Metric = {
  value: number | null;
  label: string;
  unit: string;
  note: string;
};
export type Metrics = {
  headSway: Metric;
  hipSway: Metric;
  spineChange: Metric;
  shoulderTilt: Metric;
  kneeFlex: Metric;
  tracking: Metric;
};
export type Insight = {
  title: string;
  body: string;
  drill: string;
  severity: "focus" | "info" | "good";
};
export type SwingAnalysis = {
  id: string;
  name: string;
  url: string;
  duration: number;
  analyzedDuration: number;
  width: number;
  height: number;
  frames: PoseFrame[];
  phases: PhaseTimes;
  phaseOrigin?: "estimated" | "manual";
  delegate?: "CPU" | "GPU";
};

const L = {
  NOSE: 0,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LS: 11,
  RS: 12,
  LE: 13,
  RE: 14,
  LW: 15,
  RW: 16,
  LH: 23,
  RH: 24,
  LK: 25,
  RK: 26,
  LA: 27,
  RA: 28,
};
const visible = (p?: Landmark) =>
  !!p &&
  Number.isFinite(p.x) &&
  Number.isFinite(p.y) &&
  (p.visibility ?? 1) >= 0.45;
const mid = (a: Landmark, b: Landmark): Landmark => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
const round = (x: number) => Math.round(x * 10) / 10;

export function nearestFrame(
  frames: PoseFrame[],
  time: number,
): PoseFrame | null {
  if (!frames.length) return null;
  let lo = 0,
    hi = frames.length - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (frames[m].time < time) lo = m + 1;
    else hi = m;
  }
  const current = frames[lo];
  const prev = frames[Math.max(0, lo - 1)];
  return Math.abs(current.time - time) < Math.abs(prev.time - time)
    ? current
    : prev;
}

export function phaseCandidates(frames: PoseFrame[]): {
  phases: PhaseTimes;
  completeCycle: boolean;
  reason: string;
} {
  // A hidden/occluded wrist must not discard a usable observation of the other wrist.
  const valid = frames.flatMap((f) => {
    const p = f.landmarks;
    if (!p || ![L.LS, L.RS, L.LH, L.RH].every((i) => visible(p[i]))) return [];
    const wrists = [p[L.LW], p[L.RW]].filter(visible);
    if (!wrists.length) return [];
    return [
      {
        time: f.time,
        y: wrists.reduce((sum, point) => sum + point.y, 0) / wrists.length,
        torso: Math.abs((p[L.LH].y + p[L.RH].y - p[L.LS].y - p[L.RS].y) / 2),
      },
    ];
  });
  const endTime = frames.at(-1)?.time ?? 1;
  const fallback = {
    address: valid[0]?.time ?? 0,
    top: endTime * 0.45,
    impact: endTime * 0.67,
    finish: endTime,
  };
  if (valid.length < 4)
    return {
      phases: fallback,
      completeCycle: false,
      reason: "Too few visible wrist observations. Mark checkpoints manually.",
    };
  const start = valid[0],
    finish = valid[valid.length - 1];
  const minimumLift = start.torso > 0 ? start.torso * 0.5 : Infinity;
  const lifted = valid.findIndex(
    (f, i) => i > 0 && start.y - f.y >= minimumLift,
  );
  if (lifted < 0)
    return {
      phases: fallback,
      completeCycle: false,
      reason:
        "No substantial lift-and-return cycle found. Mark checkpoints manually.",
    };
  let top = lifted,
    returned = -1;
  for (let i = lifted + 1; i < valid.length - 1; i++) {
    if (valid[i].y < valid[top].y) top = i;
    // Relative recovery tolerates drift from the address pose; exact address height is not required.
    const lift = start.y - valid[top].y;
    if (i > top && valid[i].y >= valid[top].y + lift * 0.75) {
      returned = i;
      break;
    }
  }
  if (returned < 0)
    return {
      phases: { ...fallback, top: valid[top].time },
      completeCycle: false,
      reason:
        "The observed lift has no clear return. Mark checkpoints manually.",
    };
  let impact = returned;
  for (let i = returned + 1; i < valid.length - 1; i++) {
    if (valid[i].y > valid[impact].y) impact = i;
    // Stop at the first recovered low-hand position before the follow-through rises.
    if (valid[impact].y - valid[i].y >= minimumLift * 0.35) break;
  }
  const phases = {
    address: start.time,
    top: valid[top].time,
    impact: valid[impact].time,
    finish: finish.time,
  };
  const duration = phases.impact - phases.top;
  const plausible =
    duration > 0 && duration <= 3 && phases.impact < phases.finish;
  return {
    phases,
    completeCycle: plausible,
    reason: plausible
      ? "First substantial lift-and-return cycle found."
      : "Checkpoint timing needs review. Mark top and impact manually.",
  };
}

export function estimatePhases(frames: PoseFrame[]): PhaseTimes {
  return phaseCandidates(frames).phases;
}

function at(frames: PoseFrame[], time: number): Landmark[] | null {
  const f = nearestFrame(frames, time);
  return f?.landmarks ?? null;
}

export function measureSwing(
  frames: PoseFrame[],
  phases: PhaseTimes,
  dimensions: Pick<SwingAnalysis, "width" | "height">,
): Metrics {
  // MediaPipe normalizes x by width and y by height. Express both axes in
  // image-width units so geometry matches pixels, including nonsquare videos.
  const aspectRatio =
    Number.isFinite(dimensions.width) &&
    dimensions.width > 0 &&
    Number.isFinite(dimensions.height) &&
    dimensions.height > 0
      ? dimensions.height / dimensions.width
      : NaN;
  const validDimensions = Number.isFinite(aspectRatio) && aspectRatio > 0;
  const dist = (a: Landmark, b: Landmark) =>
    Math.hypot(a.x - b.x, (a.y - b.y) * aspectRatio);
  const base = at(frames, phases.address);
  const top = at(frames, phases.top);
  const samples = frames
    .map((f) => f.landmarks)
    .filter(
      (p): p is Landmark[] =>
        !!p &&
        [L.LS, L.RS, L.LH, L.RH, L.LK, L.RK, L.LA, L.RA].every((i) =>
          visible(p[i]),
        ),
    );
  const quality = frames.length ? (samples.length / frames.length) * 100 : 0;
  const width =
    validDimensions && base && visible(base[L.LS]) && visible(base[L.RS])
      ? dist(base[L.LS], base[L.RS])
      : null;
  const validWidth = width && width > 0.045 ? width : null;
  const sway = (idx: number, both: boolean) => {
    if (!base || !validWidth) return null;
    const origin = both
      ? visible(base[idx]) && visible(base[idx + 1])
        ? mid(base[idx], base[idx + 1])
        : null
      : visible(base[idx])
        ? base[idx]
        : null;
    if (!origin) return null;
    const values = samples.flatMap((p) => {
      const now = both
        ? visible(p[idx]) && visible(p[idx + 1])
          ? mid(p[idx], p[idx + 1])
          : null
        : visible(p[idx])
          ? p[idx]
          : null;
      return now ? [(Math.abs(now.x - origin.x) / validWidth) * 100] : [];
    });
    return values.length ? Math.max(...values) : null;
  };
  // Degrees of the projected torso line relative to image vertical, NOT anatomical 3D spinal bend.
  const spine = (p: Landmark[] | null) => {
    if (
      !validDimensions ||
      !p ||
      ![L.LS, L.RS, L.LH, L.RH].every((i) => visible(p[i]))
    )
      return null;
    const s = mid(p[L.LS], p[L.RS]);
    const h = mid(p[L.LH], p[L.RH]);
    return (Math.atan2(s.x - h.x, (h.y - s.y) * aspectRatio) * 180) / Math.PI;
  };
  const baseline = spine(base);
  const changes = samples.flatMap((p) => {
    const value = spine(p);
    return value === null || baseline === null
      ? []
      : [Math.abs(value - baseline)];
  });
  const shoulderTilt =
    validDimensions && top && visible(top[L.LS]) && visible(top[L.RS])
      ? Math.abs(
          (Math.atan2(
            (top[L.LS].y - top[L.RS].y) * aspectRatio,
            Math.abs(top[L.LS].x - top[L.RS].x),
          ) *
            180) /
            Math.PI,
        )
      : null;
  const flex = (hip: Landmark, knee: Landmark, ankle: Landmark): number => {
    const v1 = { x: hip.x - knee.x, y: (hip.y - knee.y) * aspectRatio };
    const v2 = { x: ankle.x - knee.x, y: (ankle.y - knee.y) * aspectRatio };
    const degrees =
      (Math.acos(
        Math.max(
          -1,
          Math.min(
            1,
            (v1.x * v2.x + v1.y * v2.y) /
              (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1),
          ),
        ),
      ) *
        180) /
      Math.PI;
    return 180 - degrees;
  };
  const kneeValues =
    validDimensions && base
      ? [
          [L.LH, L.LK, L.LA],
          [L.RH, L.RK, L.RA],
        ].flatMap(([h, k, a]) =>
          [h, k, a].every((i) => visible(base[i]))
            ? [flex(base[h], base[k], base[a])]
            : [],
        )
      : [];
  return {
    headSway: {
      value: sway(L.NOSE, false),
      label: "Head movement",
      unit: "%",
      note: "Maximum horizontal nose movement as % of address shoulder width",
    },
    hipSway: {
      value: sway(L.LH, true),
      label: "Hip movement",
      unit: "%",
      note: "Maximum horizontal midpoint movement as % of address shoulder width",
    },
    spineChange: {
      value: changes.length ? Math.max(...changes) : null,
      label: "Torso tilt change",
      unit: "°",
      note: "Maximum change in projected torso angle relative to address",
    },
    shoulderTilt: {
      value: shoulderTilt,
      label: "Shoulder line at top",
      unit: "°",
      note: "Image-plane shoulder line angle, not 3D shoulder rotation",
    },
    kneeFlex: {
      value: kneeValues.length
        ? kneeValues.reduce((a, b) => a + b, 0) / kneeValues.length
        : null,
      label: "Knee flex at address",
      unit: "°",
      note: "Average projected knee flex; camera angle affects reading",
    },
    tracking: {
      value: quality,
      label: "Pose coverage",
      unit: "%",
      note: "Fraction of samples with shoulders, hips, knees and ankles tracked",
    },
  };
}

export function coachingInsights(metrics: Metrics): Insight[] {
  const insights: Insight[] = [];
  const quality = metrics.tracking.value ?? 0;
  if (quality < 65)
    insights.push({
      title: "Improve camera framing",
      body: `Pose landmarks appeared in only ${Math.round(quality)}% of samples. Retake from a stable tripod with your full body visible and good light.`,
      drill:
        "Set the camera around hand height, several steps away, with your feet and entire club path in frame.",
      severity: "focus",
    });
  if (
    quality >= 65 &&
    metrics.headSway.value !== null &&
    metrics.headSway.value > 28
  )
    insights.push({
      title: "Review lateral head movement",
      body: `Detected up to ${round(metrics.headSway.value)}% of shoulder width in horizontal head movement. Some head movement is normal; look at the annotated frames to decide whether it matters.`,
      drill:
        "Film three slow half swings while keeping balance centered; compare the head trace rather than trying to hold your head rigid.",
      severity: "focus",
    });
  if (
    quality >= 65 &&
    metrics.hipSway.value !== null &&
    metrics.hipSway.value > 32
  )
    insights.push({
      title: "Inspect lateral hip movement",
      body: `Hip midpoint shifted up to ${round(metrics.hipSway.value)}% of shoulder width on screen. A front-view camera cannot separate rotation, sway, and perspective perfectly.`,
      drill:
        "Make three controlled waist-high swings next to a vertical reference line, checking balance at address and finish.",
      severity: "focus",
    });
  if (
    quality >= 65 &&
    metrics.spineChange.value !== null &&
    metrics.spineChange.value > 18
  )
    insights.push({
      title: "Check torso tilt consistency",
      body: `The projected torso angle varied by about ${round(metrics.spineChange.value)}°. Review whether this is intentional motion, camera perspective, or a repeatable posture change.`,
      drill:
        "Record slow-motion practice swings keeping the camera fixed; pause at address, top, and the return to the ball.",
      severity: "info",
    });
  if (
    quality >= 65 &&
    metrics.headSway.value !== null &&
    metrics.headSway.value < 16
  )
    insights.push({
      title: "Relatively stable head trace",
      body: `Lateral nose movement stayed within ${round(metrics.headSway.value)}% of shoulder width in this clip. This is an observation, not a swing-quality score.`,
      drill:
        "Repeat with the same camera setup and compare consistency across 5 swings.",
      severity: "good",
    });
  if (insights.length === 0)
    insights.push({
      title: "Establish your baseline",
      body: "We captured a first-pass pose trace. Review the estimated top and impact labels and correct them if needed before comparing swings.",
      drill:
        "Film 5 swings from a fixed face-on camera, then compare head and hip traces across clips.",
      severity: "info",
    });
  return insights.slice(0, 4);
}

export const metricText = (m: Metric) =>
  m.value == null ? "—" : `${round(m.value)}${m.unit}`;
