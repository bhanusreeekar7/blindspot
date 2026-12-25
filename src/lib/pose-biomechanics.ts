export type PoseExerciseId =
  | "squat"
  | "pushup"
  | "bicep_curl"
  | "shoulder_press"
  | "plank";

export interface PoseExerciseSpec {
  id: PoseExerciseId;
  name: string;
  targetLabel: string;
  setupHint: string;
  primaryMetricName: string;
}

export const POSE_EXERCISES: PoseExerciseSpec[] = [
  {
    id: "squat",
    name: "Bodyweight Squat",
    targetLabel: "Knee angle below 95° at bottom",
    setupHint: "Step back 2m at a slight 45° side angle so hips and knees stay visible",
    primaryMetricName: "Knee bend",
  },
  {
    id: "pushup",
    name: "Push-Up",
    targetLabel: "Elbow below 95°, straight hip line",
    setupHint: "Place phone low on the floor to your side so shoulders, hips, and ankles align",
    primaryMetricName: "Elbow bend",
  },
  {
    id: "bicep_curl",
    name: "Bicep Curl",
    targetLabel: "Full curl below 55°, elbows pinned",
    setupHint: "Stand side-on to camera so shoulder, elbow, and wrist stay in frame",
    primaryMetricName: "Elbow curl",
  },
  {
    id: "shoulder_press",
    name: "Overhead Press",
    targetLabel: "Full lockout above 158° overhead",
    setupHint: "Face the camera with both arms visible from waist to overhead",
    primaryMetricName: "Arm lockout",
  },
  {
    id: "plank",
    name: "Forearm Plank",
    targetLabel: "Body line between 162° and 180°",
    setupHint: "Set camera to your side at floor level so shoulder, hip, and ankle are clear",
    primaryMetricName: "Body line",
  },
];

export interface LandmarkPoint {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface PoseTrackerMemory {
  stage: "up" | "down";
  reps: number;
  smoothedPrimary: number | null;
  smoothedSecondary: number | null;
  goodFrames: number;
  totalFrames: number;
  plankHoldMs: number;
  lastTimestampMs: number | null;
  minBottomAngle: number;
  faultCounts: Record<string, number>;
}

export function createPoseMemory(): PoseTrackerMemory {
  return {
    stage: "up",
    reps: 0,
    smoothedPrimary: null,
    smoothedSecondary: null,
    goodFrames: 0,
    totalFrames: 0,
    plankHoldMs: 0,
    lastTimestampMs: null,
    minBottomAngle: 180,
    faultCounts: {},
  };
}

export interface FrameEvaluation {
  reps: number;
  holdSeconds: number;
  stage: "up" | "down";
  primaryAngle: number | null;
  secondaryAngle: number | null;
  formScore: number; // 0..100
  status: "setup" | "good" | "caution" | "fault";
  issueCode: string | null;
  cueText: string;
  faultyJointIndices: number[];
  activeAngleJointIndex: number | null;
  repJustCompleted: boolean;
}

// MediaPipe Pose landmark indices
const LM = {
  L_SHOULDER: 11,
  R_SHOULDER: 12,
  L_ELBOW: 13,
  R_ELBOW: 14,
  L_WRIST: 15,
  R_WRIST: 16,
  L_HIP: 23,
  R_HIP: 24,
  L_KNEE: 25,
  R_KNEE: 26,
  L_ANKLE: 27,
  R_ANKLE: 28,
} as const;

export const SKELETON_CONNECTIONS: Array<[number, number]> = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];

function computeAngleDeg(a: LandmarkPoint, b: LandmarkPoint, c: LandmarkPoint): number {
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const dot = abx * cbx + aby * cby;
  const mag = Math.hypot(abx, aby) * Math.hypot(cbx, cby);
  if (mag < 1e-6) return 180;
  const cos = Math.max(-1, Math.min(1, dot / mag));
  return Math.round((Math.acos(cos) * 180) / Math.PI);
}

function ema(prev: number | null, next: number, alpha = 0.35): number {
  return prev === null ? next : Math.round(prev * (1 - alpha) + next * alpha);
}

function pickSide(landmarks: LandmarkPoint[], leftIdx: number[], rightIdx: number[]): "left" | "right" {
  const leftVis = leftIdx.reduce((s, i) => s + (landmarks[i]?.visibility ?? 0), 0);
  const rightVis = rightIdx.reduce((s, i) => s + (landmarks[i]?.visibility ?? 0), 0);
  return leftVis >= rightVis ? "left" : "right";
}

function isVisible(landmarks: LandmarkPoint[], indices: number[], minVis = 0.42): boolean {
  return indices.every((i) => (landmarks[i]?.visibility ?? 0) >= minVis);
}

export function evaluatePoseFrame(
  exercise: PoseExerciseId,
  landmarks: LandmarkPoint[] | null,
  mem: PoseTrackerMemory,
  nowMs: number
): FrameEvaluation {
  const formScore =
    mem.totalFrames > 0 ? Math.round((mem.goodFrames / mem.totalFrames) * 100) : 100;

  if (!landmarks || landmarks.length < 29) {
    return {
      reps: mem.reps,
      holdSeconds: Math.floor(mem.plankHoldMs / 1000),
      stage: mem.stage,
      primaryAngle: null,
      secondaryAngle: null,
      formScore,
      status: "setup",
      issueCode: null,
      cueText: "Step into frame so your full body is visible",
      faultyJointIndices: [],
      activeAngleJointIndex: null,
      repJustCompleted: false,
    };
  }

  let repJustCompleted = false;
  let status: FrameEvaluation["status"] = "good";
  let issueCode: string | null = null;
  let cueText = "Clean form — keep moving smoothly";
  let faultyJointIndices: number[] = [];
  let activeAngleJointIndex: number | null = null;

  if (exercise === "squat") {
    const side = pickSide(
      landmarks,
      [LM.L_SHOULDER, LM.L_HIP, LM.L_KNEE, LM.L_ANKLE],
      [LM.R_SHOULDER, LM.R_HIP, LM.R_KNEE, LM.R_ANKLE]
    );
    const sIdx = side === "left" ? LM.L_SHOULDER : LM.R_SHOULDER;
    const hIdx = side === "left" ? LM.L_HIP : LM.R_HIP;
    const kIdx = side === "left" ? LM.L_KNEE : LM.R_KNEE;
    const aIdx = side === "left" ? LM.L_ANKLE : LM.R_ANKLE;

    if (!isVisible(landmarks, [sIdx, hIdx, kIdx, aIdx])) {
      return {
        reps: mem.reps,
        holdSeconds: 0,
        stage: mem.stage,
        primaryAngle: mem.smoothedPrimary,
        secondaryAngle: mem.smoothedSecondary,
        formScore,
        status: "setup",
        issueCode: null,
        cueText: "Step back slightly so hips, knees, and ankles stay in view",
        faultyJointIndices: [],
        activeAngleJointIndex: null,
        repJustCompleted: false,
      };
    }

    const kneeAngle = ema(
      mem.smoothedPrimary,
      computeAngleDeg(landmarks[hIdx], landmarks[kIdx], landmarks[aIdx])
    );
    const hipTorsoAngle = ema(
      mem.smoothedSecondary,
      computeAngleDeg(landmarks[sIdx], landmarks[hIdx], landmarks[kIdx])
    );
    mem.smoothedPrimary = kneeAngle;
    mem.smoothedSecondary = hipTorsoAngle;
    activeAngleJointIndex = kIdx;
    mem.totalFrames += 1;

    if (kneeAngle < 135) {
      mem.minBottomAngle = Math.min(mem.minBottomAngle, kneeAngle);
    }

    if (kneeAngle <= 102) {
      mem.stage = "down";
    } else if (kneeAngle >= 156 && mem.stage === "down") {
      mem.stage = "up";
      mem.reps += 1;
      repJustCompleted = true;
      mem.minBottomAngle = 180;
    }

    // Form checks
    if (hipTorsoAngle < 54 && kneeAngle < 135) {
      status = "fault";
      issueCode = "squat_chest_collapse";
      cueText = `Chest collapsing forward (${hipTorsoAngle}°) — brace core and keep torso upright`;
      faultyJointIndices = [hIdx, sIdx];
      mem.faultCounts[issueCode] = (mem.faultCounts[issueCode] ?? 0) + 1;
    } else if (kneeAngle > 105 && kneeAngle < 132 && mem.stage === "up") {
      status = "caution";
      issueCode = "squat_shallow_depth";
      cueText = `Drop hips deeper — knee at ${kneeAngle}°, aim below 95°`;
      faultyJointIndices = [kIdx];
      mem.faultCounts[issueCode] = (mem.faultCounts[issueCode] ?? 0) + 1;
    } else {
      mem.goodFrames += 1;
      cueText =
        mem.stage === "down"
          ? `Good depth (${kneeAngle}°) — drive up through mid-foot`
          : `Solid stance — ready for rep ${mem.reps + 1}`;
    }
  } else if (exercise === "pushup") {
    const side = pickSide(
      landmarks,
      [LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST, LM.L_HIP, LM.L_ANKLE],
      [LM.R_SHOULDER, LM.R_ELBOW, LM.R_WRIST, LM.R_HIP, LM.R_ANKLE]
    );
    const sIdx = side === "left" ? LM.L_SHOULDER : LM.R_SHOULDER;
    const eIdx = side === "left" ? LM.L_ELBOW : LM.R_ELBOW;
    const wIdx = side === "left" ? LM.L_WRIST : LM.R_WRIST;
    const hIdx = side === "left" ? LM.L_HIP : LM.R_HIP;
    const aIdx = side === "left" ? LM.L_ANKLE : LM.R_ANKLE;

    if (!isVisible(landmarks, [sIdx, eIdx, wIdx, hIdx])) {
      return {
        reps: mem.reps,
        holdSeconds: 0,
        stage: mem.stage,
        primaryAngle: mem.smoothedPrimary,
        secondaryAngle: mem.smoothedSecondary,
        formScore,
        status: "setup",
        issueCode: null,
        cueText: "Place camera to your side so shoulder, elbow, and hip stay visible",
        faultyJointIndices: [],
        activeAngleJointIndex: null,
        repJustCompleted: false,
      };
    }

    const elbowAngle = ema(
      mem.smoothedPrimary,
      computeAngleDeg(landmarks[sIdx], landmarks[eIdx], landmarks[wIdx])
    );
    const bodyLine = isVisible(landmarks, [aIdx], 0.3)
      ? ema(mem.smoothedSecondary, computeAngleDeg(landmarks[sIdx], landmarks[hIdx], landmarks[aIdx]))
      : 172;
    mem.smoothedPrimary = elbowAngle;
    mem.smoothedSecondary = bodyLine;
    activeAngleJointIndex = eIdx;
    mem.totalFrames += 1;

    if (elbowAngle <= 96) {
      mem.stage = "down";
    } else if (elbowAngle >= 150 && mem.stage === "down") {
      mem.stage = "up";
      mem.reps += 1;
      repJustCompleted = true;
    }

    if (bodyLine < 156) {
      status = "fault";
      issueCode = "pushup_hip_sag";
      cueText = `Hips breaking alignment (${bodyLine}°) — squeeze glutes and brace core`;
      faultyJointIndices = [hIdx];
      mem.faultCounts[issueCode] = (mem.faultCounts[issueCode] ?? 0) + 1;
    } else if (elbowAngle > 100 && elbowAngle < 130 && mem.stage === "up") {
      status = "caution";
      issueCode = "pushup_half_rep";
      cueText = `Lower chest further — elbow at ${elbowAngle}°, aim below 95°`;
      faultyJointIndices = [eIdx];
      mem.faultCounts[issueCode] = (mem.faultCounts[issueCode] ?? 0) + 1;
    } else {
      mem.goodFrames += 1;
      cueText =
        mem.stage === "down"
          ? `Full depth (${elbowAngle}°) — press back cleanly`
          : `Tight plank line (${bodyLine}°) — ready for rep ${mem.reps + 1}`;
    }
  } else if (exercise === "bicep_curl") {
    const side = pickSide(
      landmarks,
      [LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST, LM.L_HIP],
      [LM.R_SHOULDER, LM.R_ELBOW, LM.R_WRIST, LM.R_HIP]
    );
    const sIdx = side === "left" ? LM.L_SHOULDER : LM.R_SHOULDER;
    const eIdx = side === "left" ? LM.L_ELBOW : LM.R_ELBOW;
    const wIdx = side === "left" ? LM.L_WRIST : LM.R_WRIST;
    const hIdx = side === "left" ? LM.L_HIP : LM.R_HIP;

    if (!isVisible(landmarks, [sIdx, eIdx, wIdx, hIdx])) {
      return {
        reps: mem.reps,
        holdSeconds: 0,
        stage: mem.stage,
        primaryAngle: mem.smoothedPrimary,
        secondaryAngle: mem.smoothedSecondary,
        formScore,
        status: "setup",
        issueCode: null,
        cueText: "Stand side-on with shoulder, elbow, wrist, and hip visible",
        faultyJointIndices: [],
        activeAngleJointIndex: null,
        repJustCompleted: false,
      };
    }

    const curlAngle = ema(
      mem.smoothedPrimary,
      computeAngleDeg(landmarks[sIdx], landmarks[eIdx], landmarks[wIdx])
    );
    const elbowSwing = ema(
      mem.smoothedSecondary,
      computeAngleDeg(landmarks[eIdx], landmarks[sIdx], landmarks[hIdx])
    );
    mem.smoothedPrimary = curlAngle;
    mem.smoothedSecondary = elbowSwing;
    activeAngleJointIndex = eIdx;
    mem.totalFrames += 1;

    if (curlAngle <= 56) {
      mem.stage = "down"; // peak contraction
    } else if (curlAngle >= 145 && mem.stage === "down") {
      mem.stage = "up";
      mem.reps += 1;
      repJustCompleted = true;
    }

    if (elbowSwing > 34) {
      status = "fault";
      issueCode = "curl_elbow_swing";
      cueText = `Elbow swinging forward (${elbowSwing}°) — pin upper arm to your ribs`;
      faultyJointIndices = [sIdx, eIdx];
      mem.faultCounts[issueCode] = (mem.faultCounts[issueCode] ?? 0) + 1;
    } else {
      mem.goodFrames += 1;
      cueText =
        mem.stage === "down"
          ? `Peak squeeze (${curlAngle}°) — lower slowly with control`
          : `Elbows locked in — curl for rep ${mem.reps + 1}`;
    }
  } else if (exercise === "shoulder_press") {
    const side = pickSide(
      landmarks,
      [LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST],
      [LM.R_SHOULDER, LM.R_ELBOW, LM.R_WRIST]
    );
    const sIdx = side === "left" ? LM.L_SHOULDER : LM.R_SHOULDER;
    const eIdx = side === "left" ? LM.L_ELBOW : LM.R_ELBOW;
    const wIdx = side === "left" ? LM.L_WRIST : LM.R_WRIST;

    if (!isVisible(landmarks, [sIdx, eIdx, wIdx])) {
      return {
        reps: mem.reps,
        holdSeconds: 0,
        stage: mem.stage,
        primaryAngle: mem.smoothedPrimary,
        secondaryAngle: mem.smoothedSecondary,
        formScore,
        status: "setup",
        issueCode: null,
        cueText: "Face the camera with full arms visible overhead",
        faultyJointIndices: [],
        activeAngleJointIndex: null,
        repJustCompleted: false,
      };
    }

    const elbowAngle = ema(
      mem.smoothedPrimary,
      computeAngleDeg(landmarks[sIdx], landmarks[eIdx], landmarks[wIdx])
    );
    const shoulderTilt = Math.round(
      Math.abs((landmarks[LM.L_SHOULDER]?.y ?? 0) - (landmarks[LM.R_SHOULDER]?.y ?? 0)) * 100
    );
    mem.smoothedPrimary = elbowAngle;
    mem.smoothedSecondary = shoulderTilt;
    activeAngleJointIndex = eIdx;
    mem.totalFrames += 1;

    if (elbowAngle >= 156 && landmarks[wIdx].y < landmarks[sIdx].y) {
      mem.stage = "down"; // locked overhead
    } else if (elbowAngle <= 96 && mem.stage === "down") {
      mem.stage = "up";
      mem.reps += 1;
      repJustCompleted = true;
    }

    if (shoulderTilt > 7) {
      status = "fault";
      issueCode = "press_uneven_shoulders";
      cueText = "Shoulders tilting unevenly — brace ribs down and press symmetrically";
      faultyJointIndices = [LM.L_SHOULDER, LM.R_SHOULDER];
      mem.faultCounts[issueCode] = (mem.faultCounts[issueCode] ?? 0) + 1;
    } else {
      mem.goodFrames += 1;
      cueText =
        mem.stage === "down"
          ? `Clean overhead lockout (${elbowAngle}°) — control back to rack`
          : `Rack set — drive overhead for rep ${mem.reps + 1}`;
    }
  } else {
    // Plank hold
    const side = pickSide(
      landmarks,
      [LM.L_SHOULDER, LM.L_HIP, LM.L_ANKLE],
      [LM.R_SHOULDER, LM.R_HIP, LM.R_ANKLE]
    );
    const sIdx = side === "left" ? LM.L_SHOULDER : LM.R_SHOULDER;
    const hIdx = side === "left" ? LM.L_HIP : LM.R_HIP;
    const aIdx = side === "left" ? LM.L_ANKLE : LM.R_ANKLE;

    if (!isVisible(landmarks, [sIdx, hIdx, aIdx])) {
      return {
        reps: 0,
        holdSeconds: Math.floor(mem.plankHoldMs / 1000),
        stage: "up",
        primaryAngle: mem.smoothedPrimary,
        secondaryAngle: null,
        formScore,
        status: "setup",
        issueCode: null,
        cueText: "Place camera to your side so shoulder, hip, and ankle align",
        faultyJointIndices: [],
        activeAngleJointIndex: null,
        repJustCompleted: false,
      };
    }

    const bodyLine = ema(
      mem.smoothedPrimary,
      computeAngleDeg(landmarks[sIdx], landmarks[hIdx], landmarks[aIdx])
    );
    mem.smoothedPrimary = bodyLine;
    activeAngleJointIndex = hIdx;
    mem.totalFrames += 1;

    const dt =
      mem.lastTimestampMs !== null ? Math.min(250, Math.max(0, nowMs - mem.lastTimestampMs)) : 0;
    mem.lastTimestampMs = nowMs;

    if (bodyLine < 158) {
      status = "fault";
      issueCode = "plank_hip_break";
      cueText = `Body line broken (${bodyLine}°) — tuck pelvis and brace core tight`;
      faultyJointIndices = [hIdx];
      mem.faultCounts[issueCode] = (mem.faultCounts[issueCode] ?? 0) + 1;
    } else {
      mem.goodFrames += 1;
      mem.plankHoldMs += dt;
      cueText = `Straight line (${bodyLine}°) — hold steady`;
    }
  }

  return {
    reps: mem.reps,
    holdSeconds: Math.floor(mem.plankHoldMs / 1000),
    stage: mem.stage,
    primaryAngle: mem.smoothedPrimary,
    secondaryAngle: mem.smoothedSecondary,
    formScore:
      mem.totalFrames > 0 ? Math.round((mem.goodFrames / mem.totalFrames) * 100) : 100,
    status,
    issueCode,
    cueText,
    faultyJointIndices,
    activeAngleJointIndex,
    repJustCompleted,
  };
}
