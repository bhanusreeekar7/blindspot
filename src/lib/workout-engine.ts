import type { MuscleGroup, WorkoutBlindSpot, WorkoutSet } from "@/types/app";

const EXERCISE_GROUPS: Array<{ keywords: string[]; group: MuscleGroup }> = [
  {
    group: "push",
    keywords: [
      "bench",
      "chest",
      "pushup",
      "push-up",
      "push up",
      "incline",
      "fly",
      "pec",
      "shoulder press",
      "overhead press",
      "ohp",
      "arnold",
      "lateral raise",
      "dip",
      "tricep",
      "pushdown",
      "skullcrusher",
    ],
  },
  {
    group: "pull",
    keywords: [
      "pullup",
      "pull-up",
      "pull up",
      "chinup",
      "lat pulldown",
      "pulldown",
      "row",
      "deadlift",
      "face pull",
      "rear delt",
      "shrug",
      "bicep",
      "curl",
      "hammer",
      "back",
    ],
  },
  {
    group: "legs",
    keywords: [
      "squat",
      "leg press",
      "lunge",
      "rdl",
      "romanian",
      "hamstring",
      "leg curl",
      "leg extension",
      "calf",
      "hip thrust",
      "bulgarian",
      "hack squat",
    ],
  },
  {
    group: "core",
    keywords: ["plank", "crunch", "leg raise", "ab", "core", "russian twist", "cable crunch"],
  },
  {
    group: "cardio",
    keywords: ["run", "treadmill", "cycle", "cycling", "jog", "walk", "skip", "jump rope", "hiit"],
  },
];

export function classifyMuscleGroup(exercise: string): MuscleGroup {
  const lower = exercise.toLowerCase();
  for (const entry of EXERCISE_GROUPS) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      return entry.group;
    }
  }
  return "push";
}

export interface WorkoutSummary {
  totalSets: number;
  totalVolumeKg: number;
  estCaloriesBurned: number;
  postWorkoutProteinTargetG: number;
  byGroup: Record<MuscleGroup, number>;
  blindSpots: WorkoutBlindSpot[];
}

export function analyzeWorkoutSession(sets: WorkoutSet[]): WorkoutSummary {
  const byGroup: Record<MuscleGroup, number> = {
    push: 0,
    pull: 0,
    legs: 0,
    core: 0,
    cardio: 0,
  };

  let totalVolumeKg = 0;
  for (const s of sets) {
    byGroup[s.muscleGroup] = (byGroup[s.muscleGroup] ?? 0) + 1;
    totalVolumeKg += s.volumeKg;
  }

  const totalSets = sets.length;
  // Deterministic gym expenditure estimate (~14 kcal/working set + volume factor)
  const estCaloriesBurned =
    totalSets === 0 ? 0 : Math.round(totalSets * 16 + totalVolumeKg * 0.015);
  // Post-workout clean protein recommendation scaled to working volume
  const postWorkoutProteinTargetG =
    totalSets === 0 ? 30 : Math.min(45, Math.max(25, 24 + Math.floor(totalSets * 1.5)));

  const blindSpots: WorkoutBlindSpot[] = [];

  // 1. Joint / Pain BlindSpot (highest priority safety alert)
  const painSets = sets.filter((s) => Boolean(s.painNote && s.painNote.trim()));
  if (painSets.length > 0) {
    const latest = painSets[painSets.length - 1];
    blindSpots.push({
      id: "pain-signal",
      severity: "high",
      title: `Joint Stress Flagged on ${latest.exercise}`,
      detail: `Reported: "${latest.painNote}". Pushing heavy load through sharp tightness risks a 4-week setback.`,
      fixAction: "Drop load 20%, tuck elbows 45°, or swap to a joint-friendly cable/machine variation.",
    });
  }

  // 2. Push vs. Pull Imbalance BlindSpot
  if (byGroup.push >= 3 && byGroup.pull === 0) {
    blindSpots.push({
      id: "push-pull-imbalance",
      severity: "medium",
      title: `Push-Heavy Imbalance (${byGroup.push} Push · 0 Pull)`,
      detail: "Skipping pulling work rounds shoulders forward and stresses your rotator cuff.",
      fixAction: "Superset 2 light sets of Face Pulls or Band Pull-Aparts right now.",
    });
  }

  // 3. Legs / Posterior Chain BlindSpot
  if (totalSets >= 5 && byGroup.legs === 0) {
    blindSpots.push({
      id: "legs-skipped",
      severity: "medium",
      title: "Zero Lower-Body Volume Logged",
      detail: "Upper-only splits stall total metabolic burn and strength foundation.",
      fixAction: "Queue Squats or Romanian Deadlifts as your next session opener.",
    });
  }

  // 4. Junk Volume / Fatigue BlindSpot
  const highRpeCount = sets.filter((s) => (s.rpe ?? 0) >= 9.5).length;
  if (highRpeCount >= 3) {
    blindSpots.push({
      id: "cns-fatigue",
      severity: "medium",
      title: `High Fatigue (${highRpeCount} Sets at RPE 9.5+)`,
      detail: "Going to absolute failure on every set degrades form and spikes cortisol.",
      fixAction: "Extend rest timer to 120s and keep 1–2 reps in reserve (RPE 8).",
    });
  }

  if (blindSpots.length === 0 && totalSets > 0) {
    blindSpots.push({
      id: "balanced-session",
      severity: "good",
      title: "Clean, Balanced Training Stimulus",
      detail: `${totalSets} sets · ${totalVolumeKg.toLocaleString("en-IN")} kg lifted with zero pain flags.`,
      fixAction: `Hit ${postWorkoutProteinTargetG}g clean protein post-workout — scan any bar/shake in the Scan tab first!`,
    });
  }

  return {
    totalSets,
    totalVolumeKg,
    estCaloriesBurned,
    postWorkoutProteinTargetG,
    byGroup,
    blindSpots,
  };
}

/**
 * Deterministic fallback parser for spoken Hinglish/English set logs when LLM tool call misses.
 * Example: "Bench press 60 kilo 8 reps, shoulder tight lag raha hai"
 */
export function parseSetFromUtterance(text: string): {
  exercise: string;
  weightKg: number;
  reps: number;
  rpe?: number;
  painNote?: string;
} | null {
  const lower = text.toLowerCase();
  const weightMatch = lower.match(/(\d+(?:\.\d+)?)\s*(?:kg|kilo|kilos|kilogram)/);
  const repsMatch = lower.match(/(\d+)\s*(?:rep|reps|baar|times)/);

  if (!weightMatch && !repsMatch) return null;

  const weightKg = weightMatch ? Number(weightMatch[1]) : 0;
  const reps = repsMatch ? Number(repsMatch[1]) : 10;

  // Match known exercise name
  const knownNames = [
    "Incline Bench Press",
    "Bench Press",
    "Shoulder Press",
    "Overhead Press",
    "Lat Pulldown",
    "Barbell Row",
    "Dumbbell Row",
    "Face Pull",
    "Bicep Curl",
    "Tricep Pushdown",
    "Romanian Deadlift",
    "Deadlift",
    "Leg Press",
    "Squat",
    "Pull-Up",
    "Push-Up",
    "Lunge",
    "Plank",
    "Lateral Raise",
  ];

  let exercise = "Working Set";
  for (const name of knownNames) {
    const token = name.toLowerCase().replace("-", " ");
    if (lower.includes(token) || lower.includes(name.toLowerCase().split(" ")[0])) {
      exercise = name;
      break;
    }
  }

  let painNote: string | undefined;
  const painHints = ["pain", "dard", "tight", "pinch", "hurts", "sore", "ache", "strain", "shoulder", "lower back", "knee", "wrist"];
  if (painHints.some((p) => lower.includes(p)) && ["pain", "dard", "tight", "pinch", "hurts", "strain", "ache"].some((p) => lower.includes(p))) {
    painNote = text.slice(0, 90);
  }

  return {
    exercise,
    weightKg,
    reps,
    painNote,
  };
}
