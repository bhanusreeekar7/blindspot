import { createHmac, timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  addHubWorkoutSet,
  getHubState,
  setHubFoodDecision,
  setHubGoal,
  triggerHubRestTimer,
} from "@/lib/session-bus";
import { analyzeWorkoutSession } from "@/lib/workout-engine";

const samvaadSchema = z.object({
  action: z.enum([
    "get_context",
    "switch_profile",
    "log_set",
    "log_food_decision",
    "start_rest_timer",
  ]),
  goal: z.enum(["gym_cut", "muscle_gain", "diabetic_parent", "clean_daily"]).optional(),
  exercise: z.string().optional(),
  weight_kg: z.coerce.number().optional(),
  reps: z.coerce.number().optional(),
  rpe: z.coerce.number().optional(),
  pain_note: z.string().optional(),
  decision: z.enum(["skipped", "swapped", "kept"]).optional(),
  seconds: z.coerce.number().optional(),
});

function verifySignature(req: NextRequest, rawBody: string): boolean {
  const secret = process.env.SARVAM_WEBHOOK_SECRET?.trim();
  if (!secret) return true;
  const ts = req.headers.get("sarvam-timestamp");
  const sig = req.headers.get("sarvam-signature");
  if (!ts || !sig) return false;
  const expected = createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
  const provided = sig.replace(/^sha256=/, "");
  if (expected.length !== provided.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
}

/**
 * <50ms deterministic HTTPS Tool Webhook for Sarvam Voice Agents (Samvaad).
 * Mutates live mobile app state over SSE without blocking voice turn latency.
 */
export async function POST(req: NextRequest) {
  const t0 = performance.now();
  const rawBody = await req.text();

  if (!verifySignature(req, rawBody)) {
    return NextResponse.json({ ok: false, error: "Invalid Sarvam-Signature" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = samvaadSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid tool arguments", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const latencyMs = Math.max(1, Math.round(performance.now() - t0));

  if (data.action === "get_context") {
    const hub = getHubState();
    const workout = analyzeWorkoutSession(hub.workoutSets);
    return NextResponse.json({
      ok: true,
      goal: hub.goal,
      active_scan: hub.activeScan
        ? {
            product_name: hub.activeScan.productName,
            score: hub.activeScan.score,
            verdict: hub.activeScan.verdict,
            sugar_cubes_per_100g: hub.activeScan.sugarCubesPer100g,
            treadmill_mins: hub.activeScan.treadmillMinsToBurn,
            flags: hub.activeScan.flags.map((f) => f.title),
          }
        : null,
      workout_today: {
        total_sets: workout.totalSets,
        total_volume_kg: workout.totalVolumeKg,
        by_group: workout.byGroup,
        blind_spots: workout.blindSpots.map((b) => b.title),
      },
      webhook_latency_ms: latencyMs,
    });
  }

  if (data.action === "switch_profile") {
    const goal = data.goal ?? "diabetic_parent";
    const state = setHubGoal(goal, latencyMs);
    return NextResponse.json({
      ok: true,
      goal: state.goal,
      revision: state.revision,
      webhook_latency_ms: latencyMs,
    });
  }

  if (data.action === "log_set") {
    const added = addHubWorkoutSet(
      {
        exercise: data.exercise || "Working Set",
        weightKg: data.weight_kg ?? 0,
        reps: data.reps ?? 10,
        rpe: data.rpe,
        painNote: data.pain_note,
      },
      latencyMs
    );
    return NextResponse.json({
      ok: true,
      logged_set: added.set,
      revision: added.state.revision,
      webhook_latency_ms: latencyMs,
    });
  }

  if (data.action === "log_food_decision") {
    const state = setHubFoodDecision(data.decision ?? "skipped", latencyMs);
    return NextResponse.json({
      ok: true,
      decision: data.decision ?? "skipped",
      revision: state.revision,
      webhook_latency_ms: latencyMs,
    });
  }

  const state = triggerHubRestTimer(data.seconds ?? 90, latencyMs);
  return NextResponse.json({
    ok: true,
    rest_seconds: state.restTimerSeconds,
    revision: state.revision,
    webhook_latency_ms: latencyMs,
  });
}
