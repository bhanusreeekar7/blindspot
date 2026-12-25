import { NextRequest, NextResponse } from "next/server";
import {
  appendTranscript,
  broadcastSession,
  getBudgetStatus,
  getSession,
  markSessionActive,
  recordVoiceDuration,
  updateRubricScores,
} from "@/lib/session-store";
import {
  hasSarvamApiKey,
  runLiveCoachTurnWith105B,
  scoreRubricWithPrism,
  synthesizeWithBulbul,
  transcribeWithSaaras,
} from "@/lib/sarvam-client";
import { runDemoCoachTurn } from "@/lib/demo-engine";
import type { SupportedLanguage } from "@/types/blindspot";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = getSession(id);
  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const budget = getBudgetStatus();
  if (!budget.withinCap) {
    return NextResponse.json(
      { error: `Daily credit cap (₹${budget.dailyBudgetCapInr}) reached to protect hackathon credits.` },
      { status: 429 }
    );
  }

  try {
    const contentType = req.headers.get("content-type") ?? "";
    let learnerText = "";
    let language: SupportedLanguage = session.language;
    let sttSource: "saaras:v4" | "text" = "text";

    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const audio = form.get("audio");
      const langField = form.get("language");
      if (
        langField === "hi-IN" ||
        langField === "en-IN" ||
        langField === "ta-IN" ||
        langField === "te-IN"
      ) {
        language = langField;
      }

      if (!(audio instanceof Blob)) {
        return NextResponse.json({ error: "Missing audio blob" }, { status: 400 });
      }

      if (!hasSarvamApiKey()) {
        return NextResponse.json(
          {
            error:
              "Voice recording captured! Add SARVAM_API_KEY in .env.local to transcribe live with Saaras v4 — or use the browser speech mic / quick demo buttons right now.",
            needsApiKey: true,
          },
          { status: 400 }
        );
      }

      const filename = audio instanceof File && audio.name ? audio.name : "utterance.webm";
      const stt = await transcribeWithSaaras(audio, filename, language);
      learnerText = stt.transcript;
      sttSource = "saaras:v4";
      recordVoiceDuration(12);

      if (!learnerText) {
        return NextResponse.json(
          { error: "Could not catch speech clearly — please try speaking a bit closer to the mic." },
          { status: 422 }
        );
      }
    } else {
      const body = (await req.json().catch(() => ({}))) as {
        text?: string;
        language?: SupportedLanguage;
      };
      learnerText = (body.text ?? "").trim();
      if (body.language) {
        language = body.language;
      }
      if (!learnerText) {
        return NextResponse.json({ error: "Empty utterance" }, { status: 400 });
      }
    }

    session.language = language;
    markSessionActive(session);
    appendTranscript(session, {
      role: "learner",
      text: learnerText,
      language,
    });
    broadcastSession(session);

    // Execute coach turn: Live Sarvam 105B tool-calling when key exists, else deterministic demo engine
    let replyText = "";
    let usedTools: string[] = [];
    let engine: "sarvam-105b" | "demo-fsm" = "demo-fsm";

    if (hasSarvamApiKey()) {
      try {
        const result = await runLiveCoachTurnWith105B(session, learnerText);
        replyText = result.replyText;
        usedTools = result.usedTools;
        engine = "sarvam-105b";
        // Safety net: if 105B didn't fire any tool on a clear explanation or fix, keep canvas responsive
        if (usedTools.length === 0) {
          const backup = runDemoCoachTurn(session, learnerText);
          if (backup.usedTools.length > 0) {
            usedTools = backup.usedTools;
            replyText = backup.replyText;
          }
        }
      } catch (err) {
        console.warn("[BlindSpot] 105B turn failed, falling back to deterministic FSM:", err);
        const fallback = runDemoCoachTurn(session, learnerText);
        replyText = fallback.replyText;
        usedTools = fallback.usedTools;
      }
    } else {
      const demo = runDemoCoachTurn(session, learnerText);
      replyText = demo.replyText;
      usedTools = demo.usedTools;
    }

    // Fire Sarvam Prism asynchronously OFF the critical voice response path (pushes update via SSE!)
    void scoreRubricWithPrism(session).then(({ scores, latencyMs, source }) => {
      updateRubricScores(session, scores, source, latencyMs);
    });

    // Optional Bulbul v4 Flash voice synthesis when API key is configured
    const audioBase64 = await synthesizeWithBulbul(replyText, language);

    const coachEntry = appendTranscript(session, {
      role: "coach",
      text: replyText,
      language,
      audioBase64,
    });
    broadcastSession(session);

    return NextResponse.json({
      ok: true,
      engine,
      sttSource,
      learnerText,
      coachEntry,
      usedTools,
      session,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process turn" },
      { status: 500 }
    );
  }
}
