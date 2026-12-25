import { NextRequest, NextResponse } from "next/server";
import {
  hasSarvamKey,
  runWorkoutCoachTurn,
  scoreWorkoutWithPrism,
  synthesizeWithBulbul,
  transcribeWithSaaras,
} from "@/lib/sarvam";
import {
  addHubWorkoutSet,
  getHubState,
  setHubLanguage,
  triggerHubRestTimer,
} from "@/lib/session-bus";
import { analyzeWorkoutSession } from "@/lib/workout-engine";
import type { HealthGoal, SupportedLanguage, WorkoutSet } from "@/types/app";

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") ?? "";
    let utterance = "";
    let language: SupportedLanguage = "en-IN";
    let goal: HealthGoal = getHubState().goal;
    let clientSets: WorkoutSet[] = getHubState().workoutSets;

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const audio = form.get("audio");
      const langVal = form.get("language") as SupportedLanguage | null;
      const goalVal = form.get("goal") as HealthGoal | null;
      const setsJson = form.get("sets") as string | null;
      if (langVal) language = langVal;
      if (goalVal) goal = goalVal;
      if (setsJson) {
        try {
          clientSets = JSON.parse(setsJson) as WorkoutSet[];
        } catch {
          // Keep hub sets
        }
      }

      if (!(audio instanceof Blob)) {
        return NextResponse.json({ error: "Missing audio clip" }, { status: 400 });
      }
      if (!hasSarvamKey()) {
        return NextResponse.json(
          { error: "Add SARVAM_API_KEY in .env.local for live Saaras v4 gym logging." },
          { status: 400 }
        );
      }

      const fname = audio instanceof File && audio.name ? audio.name : "gym.wav";
      const stt = await transcribeWithSaaras(audio, fname, language);
      utterance = stt.transcript;
      if (!utterance) {
        return NextResponse.json({ error: "Couldn't catch that set clearly — try speaking closer to the mic." }, { status: 422 });
      }
    } else {
      const body = (await req.json().catch(() => ({}))) as {
        text?: string;
        language?: SupportedLanguage;
        goal?: HealthGoal;
        sets?: WorkoutSet[];
      };
      utterance = (body.text ?? "").trim();
      if (body.language) language = body.language;
      if (body.goal) goal = body.goal;
      if (Array.isArray(body.sets)) clientSets = body.sets;
      if (!utterance) {
        return NextResponse.json({ error: "Empty workout command" }, { status: 400 });
      }
    }

    setHubLanguage(language);

    // Parallel: 105B tool-calling gym turn + Sarvam Prism injury/fatigue assessment
    const [turn, prism] = await Promise.all([
      runWorkoutCoachTurn(utterance, clientSets, goal, language),
      scoreWorkoutWithPrism(utterance, clientSets),
    ]);

    let loggedSet: WorkoutSet | null = null;
    let updatedSets = clientSets;

    if (turn.loggedSetInput) {
      const added = addHubWorkoutSet(turn.loggedSetInput);
      loggedSet = added.set;
      updatedSets = [added.set, ...clientSets].slice(0, 30);
    } else if (turn.restSeconds) {
      triggerHubRestTimer(turn.restSeconds);
    }

    const audioBase64 = await synthesizeWithBulbul(turn.coachReply, language);
    const summary = analyzeWorkoutSession(updatedSets);

    return NextResponse.json({
      ok: true,
      utterance,
      coachReply: turn.coachReply,
      audioBase64,
      toolUsed: turn.toolUsed,
      loggedSet,
      restSeconds: turn.restSeconds,
      prism,
      summary,
      sets: updatedSets,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Workout coach failed" },
      { status: 500 }
    );
  }
}
