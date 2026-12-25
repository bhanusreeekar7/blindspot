import { randomUUID } from "crypto";
import type {
  FoodScanResult,
  HealthGoal,
  LiveHubState,
  SupportedLanguage,
  WorkoutSet,
} from "@/types/app";
import { classifyMuscleGroup } from "@/lib/workout-engine";

type HubSubscriber = (state: LiveHubState) => void;

interface GlobalHub {
  state: LiveHubState;
  subscribers: Set<HubSubscriber>;
}

const g = globalThis as unknown as { __blindSpotMobileHub?: GlobalHub };

function getHub(): GlobalHub {
  if (!g.__blindSpotMobileHub) {
    g.__blindSpotMobileHub = {
      state: {
        revision: 1,
        goal: "gym_cut",
        language: "en-IN",
        activeScan: null,
        workoutSets: [],
        restTimerSeconds: 90,
        restTimerStartedAt: null,
        lastToolEvent: null,
      },
      subscribers: new Set(),
    };
  }
  return g.__blindSpotMobileHub;
}

export function getHubState(): LiveHubState {
  return getHub().state;
}

export function subscribeHub(fn: HubSubscriber): () => void {
  const subs = getHub().subscribers;
  subs.add(fn);
  return () => subs.delete(fn);
}

function broadcast(tool?: string, detail?: string, latencyMs = 1): LiveHubState {
  const hub = getHub();
  hub.state.revision += 1;
  if (tool && detail) {
    hub.state.lastToolEvent = {
      tool,
      detail,
      latencyMs,
      ts: Date.now(),
    };
  }
  for (const fn of hub.subscribers) {
    try {
      fn(hub.state);
    } catch {
      // Ignore closed stream
    }
  }
  return hub.state;
}

export function setHubScan(scan: FoodScanResult): LiveHubState {
  const hub = getHub();
  hub.state.activeScan = scan;
  hub.state.goal = scan.goalUsed;
  hub.state.language = scan.language;
  return broadcast("scan_complete", `${scan.productName} · Score ${scan.score}/100`);
}

export function setHubGoal(goal: HealthGoal, latencyMs = 1): LiveHubState {
  const hub = getHub();
  hub.state.goal = goal;
  return broadcast("switch_profile", `Goal switched to ${goal}`, latencyMs);
}

export function setHubFoodDecision(
  decision: "skipped" | "swapped" | "kept",
  latencyMs = 1
): LiveHubState {
  const hub = getHub();
  if (hub.state.activeScan) {
    hub.state.activeScan = { ...hub.state.activeScan, decision };
  }
  return broadcast("log_food_decision", `Marked scanned packet as ${decision}`, latencyMs);
}

export function addHubWorkoutSet(input: {
  exercise: string;
  weightKg: number;
  reps: number;
  rpe?: number;
  painNote?: string;
}, latencyMs = 1): { set: WorkoutSet; state: LiveHubState } {
  const hub = getHub();
  const weightKg = Math.max(0, Number(input.weightKg) || 0);
  const reps = Math.max(1, Math.round(Number(input.reps) || 1));
  const set: WorkoutSet = {
    id: randomUUID().slice(0, 8),
    exercise: input.exercise.trim() || "Working Set",
    muscleGroup: classifyMuscleGroup(input.exercise),
    weightKg,
    reps,
    rpe: input.rpe,
    painNote: input.painNote?.trim() || undefined,
    volumeKg: Math.round(weightKg * reps),
    loggedAt: Date.now(),
  };

  hub.state.workoutSets = [set, ...hub.state.workoutSets].slice(0, 30);
  // Auto-start 90s rest timer after logging a set
  hub.state.restTimerSeconds = 90;
  hub.state.restTimerStartedAt = Date.now();

  const state = broadcast(
    "log_set",
    `${set.exercise} · ${set.weightKg}kg × ${set.reps}${set.painNote ? " (pain flagged)" : ""}`,
    latencyMs
  );
  return { set, state };
}

export function triggerHubRestTimer(seconds = 90, latencyMs = 1): LiveHubState {
  const hub = getHub();
  hub.state.restTimerSeconds = Math.max(15, Math.min(300, Math.round(seconds)));
  hub.state.restTimerStartedAt = Date.now();
  return broadcast("start_rest_timer", `Rest timer started (${hub.state.restTimerSeconds}s)`, latencyMs);
}

export function setHubLanguage(language: SupportedLanguage): void {
  getHub().state.language = language;
}
