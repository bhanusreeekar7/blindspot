import type { LiveHubState } from "@/types/app";

export function buildSamvaadFitnessPrompt(state: LiveHubState): string {
  const scanSummary = state.activeScan
    ? `Active Scanned Packet: "${state.activeScan.productName}" (Score ${state.activeScan.score}/100, ${state.activeScan.sugarCubesPer100g} tsp sugar/100g, Flags: ${state.activeScan.flags.map((f) => f.title).join("; ") || "None"}).`
    : "No food packet scanned yet.";

  return `You are BlindSpot, a hands-free Hinglish/Indian-language Fitness & Food X-Ray Voice Co-Pilot.
Speak naturally in short, punchy 1–2 sentence replies (Hinglish, English, Tamil, or Telugu matching the user).

CURRENT PROFILE: ${state.goal}
${scanSummary}
LOGGED SETS TODAY: ${state.workoutSets.length}

LIVE APP TOOLS (call /api/samvaad/tool):
1. action="get_context" — read the latest scanned food packet & logged workout sets.
2. action="switch_profile", goal="gym_cut"|"muscle_gain"|"diabetic_parent"|"clean_daily" — switch the app's nutrition profile live when user asks e.g. "Mummy ke liye check karo, woh diabetic hain".
3. action="log_set", exercise="Bench Press", weight_kg=60, reps=8, pain_note="" — log a gym set hands-free & auto-start the 90s rest timer.
4. action="log_food_decision", decision="skipped"|"swapped"|"kept" — record whether user dodged an unhealthy packet.

Never invent nutrition numbers — only cite the exact numbers returned by get_context().`;
}

export function buildSamvaadToolManifest(origin: string) {
  const url = `${origin.replace(/\/$/, "")}/api/samvaad/tool`;
  return [
    {
      name: "get_context",
      method: "POST",
      url,
      body: { action: "get_context" },
    },
    {
      name: "switch_profile",
      method: "POST",
      url,
      body: { action: "switch_profile", goal: "{{goal}}" },
    },
    {
      name: "log_set",
      method: "POST",
      url,
      body: {
        action: "log_set",
        exercise: "{{exercise}}",
        weight_kg: "{{weight_kg}}",
        reps: "{{reps}}",
        pain_note: "{{pain_note}}",
      },
    },
    {
      name: "log_food_decision",
      method: "POST",
      url,
      body: { action: "log_food_decision", decision: "{{decision}}" },
    },
  ];
}
